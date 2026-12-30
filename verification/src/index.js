/**
 * Entry point — bot Discord + serveur OAuth.
 *
 * Routage des logs de vérification :
 *  - Log SANS IP/email → salon configuré via /setup-verification (cfg.log_channel_no_ip_id)
 *  - Log AVEC IP/email → DM à chaque ID listé dans OWNER_DM_IDS (variable .env)
 *
 * Si OWNER_DM_IDS est vide, le DM est silencieusement ignoré (pas d'erreur).
 *
 * Lecture du .env : on cherche dans cet ordre, premier trouvé gagne :
 *   1. `verification/.env` (cas standalone, dev local)
 *   2. `/home/container/.env` (Pebble Host — partagé avec les autres bots BLZ)
 *   3. `<racine repo>/.env` (clone local, .env partagé à la racine)
 *   4. `<cwd>/.env` (fallback ultime)
 *
 * Variables : on lit en priorité les noms préfixés `VERIFICATION_*` pour éviter
 * les collisions avec le bot modération (qui utilise aussi `BOT_TOKEN` mais
 * avec un token différent). Fallback sur les noms historiques sans préfixe
 * pour conserver la compat avec un `verification/.env` standalone.
 */
const path = require('node:path');
const fs = require('node:fs');
const { applyGlobalLogPolicy, isCompact, blzLine, blzWarn } = require(path.join(
  __dirname,
  '..',
  '..',
  'blz-log.js',
));
applyGlobalLogPolicy();

const candidates = [
  path.join(__dirname, '..', '.env'),               // verification/.env (standalone)
  '/home/container/.env',                            // Pebble Host (partagé)
  path.join(__dirname, '..', '..', '.env'),         // racine du repo
  path.join(process.cwd(), '.env'),                  // cwd
];
let envLoaded = false;
for (const p of candidates) {
  try {
    if (p && fs.existsSync(p)) {
      require('dotenv').config({ path: p, quiet: true });
      if (!isCompact()) console.log(`[verif] .env chargé : ${p}`);
      envLoaded = true;
      break;
    }
  } catch { /* continue */ }
}
if (!envLoaded) {
  console.warn('[verif] Aucun .env trouvé — variables d\'environnement OS uniquement.');
}

/**
 * Lit une variable préfixée `VERIFICATION_*` en priorité, fallback sur le nom
 * historique. Évite les collisions quand le bot vérif partage le `.env` du bot
 * modération (`BOT_TOKEN` modération ≠ `BOT_TOKEN` vérif).
 */
function envWithPrefix(prefixedName, fallbackName) {
  const a = process.env[prefixedName];
  if (a && String(a).trim()) return String(a).trim();
  const b = process.env[fallbackName];
  if (b && String(b).trim()) return String(b).trim();
  return '';
}

const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MessageFlags,
} = require('discord.js');

/**
 * Les logs de vérification sont des Containers (Components V2) : plus d'embed.
 * `view` = { color, title, description, fields: [{ name, value }] }
 */
function viewToPayload(view, opts = {}) {
  const container = new ContainerBuilder().setAccentColor(view.color);
  const head = [`## ${view.title}`, view.description].filter(Boolean).join('\n');
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(head.slice(0, 3000)));
  if (view.fields && view.fields.length > 0) {
    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
    for (const f of view.fields) {
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`**${f.name}**\n${String(f.value).slice(0, 900)}`),
      );
    }
  }
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`-# <t:${Math.floor(Date.now() / 1000)}:f>`),
  );
  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: opts.mentionUserId ? { users: [opts.mentionUserId] } : { parse: [] },
  };
}
const { createOAuthServer } = require('./oauthServer');
const { createBot } = require('./bot');
const { getGuildConfig } = require('./database');
const { isVpnOrProxy } = require('./geolocation');
const { VERIF_BUILD_ID } = require('./buildId');

/** Salon staff : notifier la personne lorsqu’un VPN bloque la vérification OAuth. */
const DEFAULT_VPN_NOTICE_CHANNEL_ID = '1454477176597385326';

/**
 * Lit `VERIFY_VPN_NOTICE_CHANNEL_ID`. Si défini vide → désactivé. Si absent → défaut BLZ ci-dessus.
 * @returns {string | null}
 */
function parseVpnNoticeChannelId() {
  const raw = process.env.VERIFY_VPN_NOTICE_CHANNEL_ID;
  if (raw === undefined || raw === null) return DEFAULT_VPN_NOTICE_CHANNEL_ID;
  const t = String(raw).trim();
  if (!t) return null;
  if (/^\d{17,22}$/.test(t)) return t;
  console.warn('[verif] VERIFY_VPN_NOTICE_CHANNEL_ID invalide — alerte VPN salon désactivée.');
  return null;
}

function requireEnv(name) {
  const v = process.env[name];
  if (!v || !String(v).trim()) {
    console.error(`Variable d'environnement manquante : ${name}`);
    process.exit(1);
  }
  return String(v).trim();
}

function parseOwnerDmIds(raw) {
  if (!raw) return [];
  return String(raw)
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^\d{17,22}$/.test(s));
}

async function sendChannelEmbed(client, channelId, view, opts = {}) {
  if (!channelId) return;
  try {
    const ch = await client.channels.fetch(channelId);
    if (ch && ch.isTextBased()) {
      await ch.send(viewToPayload(view, opts));
    }
  } catch (e) {
    console.error("[log] impossible d'envoyer dans le salon", channelId, e.message || e);
  }
}

async function dmUserEmbed(client, userId, view) {
  try {
    const user = await client.users.fetch(userId);
    await user.send(viewToPayload(view));
  } catch (e) {
    console.error('[dm] impossible de DM', userId, e.message || e);
  }
}

/** @param {object} geo — réservé aux DMs propriétaires (voir withSensitiveFields), jamais aux embeds publics. */
function formatConnexion(geo) {
  if (!geo) return '🌐 Localisation indisponible';
  const flag = geo.flag || '🌐';
  const country = geo.country || 'Inconnu';
  const isp = geo.isp || geo.org || '';
  return isp ? `${flag} ${country} • ${isp}` : `${flag} ${country}`;
}

/** Mention + sous-ligne `(pseudo)` (à partir d'un User Discord). */
function userField(user) {
  if (!user) return '*(inconnu)*';
  const tag = user.username ? `*(${user.username})*` : '';
  return `<@${user.id}>${tag ? `\n${tag}` : ''}`;
}

/**
 * Calcule un score d'alt sur la base du nombre de comptes liés à la même IP.
 * Renvoie : niveau (Haute/Moyenne/Faible), risque faux-positif (%), longueur de la barre verte.
 */
function computeAltConfidence(altCount) {
  if (altCount >= 5) return { level: 'Haute', emoji: '🔴', risk: 5, bar: 9 };
  if (altCount >= 2) return { level: 'Moyenne', emoji: '🟡', risk: 15, bar: 6 };
  return { level: 'Faible', emoji: '🟢', risk: 30, bar: 3 };
}

function progressBar(filled, total = 10) {
  const f = Math.max(0, Math.min(total, filled));
  return `\`[${'░'.repeat(f)}${' '.repeat(total - f)}]\``;
}

async function buildSuccessEmbed(client, p) {
  const user = await client.users.fetch(p.userId).catch(() => null);
  return {
    color: 0x2ecc71,
    title: '✅ Vérification Réussie',
    description:
      "L'utilisateur a passé tous les contrôles de sécurité avec succès. " +
      'Le rôle vérifié lui a été attribué automatiquement.',
    fields: [{ name: '👤 Utilisateur', value: userField(user) || `<@${p.userId}>` }],
  };
}

async function buildAltEmbed(client, p) {
  const user = await client.users.fetch(p.userId).catch(() => null);
  const altCount = (p.alts || []).length;
  const conf = computeAltConfidence(altCount);
  const altMentions = (p.alts || [])
    .slice(0, 20)
    .map((a) => `<@${a.discord_user_id}>`)
    .join(', ') || '*(aucun)*';

  return {
    color: 0xe67e22,
    title: '🟠 Compte Alternatif Détecté — Vérifié avec Alerte',
    description:
      '⚠️ **Vérification accordée** — le rôle a été attribué malgré l’alerte.\n' +
      '🚨 Un compte alternatif probable a été détecté sur ce serveur.',
    fields: [
      { name: 'Niveau de confiance', value: `${conf.emoji} **${conf.level} confiance**` },
      {
        name: 'Risque de faux positif',
        value: `Très faible (~${conf.risk}%)\n${progressBar(conf.bar)}\n*Faux positif possible : membres du même foyer ou appareil partagé.*`,
      },
      {
        name: 'Action recommandée',
        value:
          'Vérifiez les comptes listés ci-dessous. Si vous confirmez qu’il s’agit d’un alt, ' +
          'sanctionnez selon votre politique habituelle.',
      },
      { name: '👤 Utilisateur', value: userField(user) || `<@${p.userId}>` },
      { name: '🔗 Comptes liés', value: altMentions },
    ],
  };
}

async function buildFailEmbed(client, p) {
  const user = await client.users.fetch(p.userId).catch(() => null);
  const reason = p.reason || 'Raison non précisée.';
  const fields = [
    { name: '👤 Utilisateur', value: userField(user) || `<@${p.userId}>` },
    { name: 'Détail', value: String(reason).slice(0, 900) },
  ];
  if (p.existingUserId) {
    fields.push({
      name: 'Compte déjà lié à cet email',
      value: `<@${p.existingUserId}> (\`${p.existingUserId}\`)`,
    });
  }
  return {
    color: 0xe74c3c,
    title: '❌ Vérification Échouée',
    description: "L'utilisateur n'a pas pu valider son compte. Le rôle n'a **pas** été attribué.",
    fields,
  };
}

/**
 * Embed DM owner : reprend l'embed public + ajoute les champs sensibles.
 * Pays, opérateur (FAI) et IP ne sont JAMAIS affichés dans un salon : uniquement ici, en DM aux IDs de OWNER_DM_IDS.
 */
function withSensitiveFields(view, p) {
  const sensitive = [];
  sensitive.push({ name: '🌐 Connexion', value: formatConnexion(p.geo) });
  sensitive.push({ name: '🛰️ IP', value: `\`${p.ip || 'inconnue'}\`` });
  if (p.email) sensitive.push({ name: '📧 Email Discord', value: `\`${p.email}\`` });
  if (p.userAgent) sensitive.push({ name: '🖥️ User-Agent', value: `\`${String(p.userAgent).slice(0, 200)}\`` });
  return { ...view, fields: [...(view.fields || []), ...sensitive] };
}

/**
 * @param {import('discord.js').Client} client
 * @param {string[]} ownerDmIds
 * @param {object} p  payload émis par oauthServer (avec geo + alts)
 */
async function onVerificationLog(client, ownerDmIds, p, vpnNoticeChannelId) {
  const { guildId, success, alts } = p;
  const cfg = getGuildConfig(guildId);

  let publicEmbed;
  if (!success) {
    publicEmbed = await buildFailEmbed(client, p);
  } else if ((alts || []).length > 0) {
    publicEmbed = await buildAltEmbed(client, p);
  } else {
    publicEmbed = await buildSuccessEmbed(client, p);
  }

  if (cfg?.log_channel_no_ip_id) {
    await sendChannelEmbed(client, cfg.log_channel_no_ip_id, publicEmbed);
  }

  if (!success && vpnNoticeChannelId && isVpnOrProxy(p.geo)) {
    const user = await client.users.fetch(p.userId).catch(() => null);
    const mention = `<@${p.userId}>`;
    const vpnView = {
      color: 0xe67e22,
      title: '🛡️ VPN / proxy détecté',
      description:
        `${mention}\n` +
        'Ta tentative de **vérification** a été refusée parce qu’un **VPN, proxy ou sortie datacenter** a été détecté sur ta connexion.\n\n' +
        '**Merci de désactiver ton VPN** (ou proxy / Tor), puis de recommencer avec le bouton **🔐 Vérifier** sur le serveur ou la commande `/verify`.',
      fields: [{ name: '👤 Compte', value: userField(user) || mention }],
    };
    await sendChannelEmbed(client, vpnNoticeChannelId, vpnView, { mentionUserId: p.userId });
  }

  if (ownerDmIds.length > 0) {
    let dmEmbed;
    if (!success) {
      dmEmbed = await buildFailEmbed(client, p);
    } else if ((alts || []).length > 0) {
      dmEmbed = await buildAltEmbed(client, p);
    } else {
      dmEmbed = await buildSuccessEmbed(client, p);
    }
    dmEmbed = withSensitiveFields(dmEmbed, p);
    await Promise.allSettled(ownerDmIds.map((id) => dmUserEmbed(client, id, dmEmbed)));
  } else {
    console.warn(
      "[verif] OWNER_DM_IDS vide — le log avec IP n'a été envoyé à personne. " +
        'Ajoute des IDs dans le .env pour recevoir les DMs.',
    );
  }
}

async function main() {
  if (!isCompact()) {
    console.log(`[verif] Démarrage build=${VERIF_BUILD_ID} cwd=${process.cwd()}`);
  }
  // ─── Variables potentiellement en conflit avec d'autres bots du même .env ──
  // On lit `VERIFICATION_*` en priorité, fallback sur les noms historiques.
  const botToken = envWithPrefix('VERIFICATION_BOT_TOKEN', 'BOT_TOKEN');
  if (!botToken) {
    console.error(
      "[verif] Variable manquante : VERIFICATION_BOT_TOKEN (ou BOT_TOKEN).\n" +
        '       Ce token DOIT être différent de celui du bot modération.',
    );
    process.exit(1);
  }
  const clientId = envWithPrefix('VERIFICATION_CLIENT_ID', 'DISCORD_CLIENT_ID');
  if (!clientId) {
    console.error("[verif] Variable manquante : VERIFICATION_CLIENT_ID (ou DISCORD_CLIENT_ID).");
    process.exit(1);
  }
  const clientSecret = envWithPrefix('VERIFICATION_CLIENT_SECRET', 'DISCORD_CLIENT_SECRET');
  if (!clientSecret) {
    console.error("[verif] Variable manquante : VERIFICATION_CLIENT_SECRET (ou DISCORD_CLIENT_SECRET).");
    process.exit(1);
  }

  // ─── Variables uniques au bot vérif (pas de conflit possible) ─────────────
  const redirectUri = requireEnv('OAUTH_REDIRECT_URI');
  const publicBaseUrl = requireEnv('PUBLIC_BASE_URL');
  const stateSecret = requireEnv('OAUTH_STATE_SECRET');
  const httpPort = parseInt(process.env.HTTP_PORT || '3782', 10);
  const httpHost = String(process.env.HTTP_HOST || '0.0.0.0').trim();
  const trustedProxySecret = String(process.env.VERIFY_PROXY_SECRET || '').trim() || null;
  const trustedProxyIps = String(process.env.VERIFY_PROXY_IPS || '')
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const ownerDmIds = parseOwnerDmIds(process.env.OWNER_DM_IDS);
  const vpnNoticeChannelId = parseVpnNoticeChannelId();
  if (!isCompact()) {
    if (vpnNoticeChannelId) {
      console.log(`[verif] Alerte VPN (ping membre) → salon <#${vpnNoticeChannelId}>`);
    } else {
      console.log('[verif] Alerte VPN salon désactivée (VERIFY_VPN_NOTICE_CHANNEL_ID vide).');
    }
    if (ownerDmIds.length === 0) {
      console.warn(
        '[verif] OWNER_DM_IDS non défini — logs IP non envoyés par DM.',
      );
    } else {
      console.log(`[verif] Logs avec IP → DM à ${ownerDmIds.length} owner(s)`);
    }
  }

  const { client } = createBot({
    clientId,
    redirectUri,
  });

  await client.login(botToken);

  const { server } = createOAuthServer({
    botToken,
    clientId,
    clientSecret,
    redirectUri,
    publicBaseUrl,
    stateSecret,
    httpPort,
    httpHost,
    trustedProxySecret,
    trustedProxyIps,
    onVerificationLog: (payload) =>
      onVerificationLog(client, ownerDmIds, payload, vpnNoticeChannelId),
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    client.destroy();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

// Gardes anti-crash : ce bot est exposé sur Internet (serveur OAuth public).
// On log mais on NE tue PAS le process, pour qu'une requête/interaction malformée
// d'un attaquant ne puisse pas faire tomber la vérification.
process.on('unhandledRejection', (reason) => {
  console.error('[verif] unhandledRejection:', reason?.stack || reason?.message || reason);
});
process.on('uncaughtException', (err) => {
  console.error('[verif] uncaughtException:', err?.stack || err?.message || err);
});

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
