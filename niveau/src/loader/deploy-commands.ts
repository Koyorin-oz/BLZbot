// DESTINATION: niveau/src/loader/deploy-commands.ts  (remplace utils/deploy-commands.js)
import type { Client } from 'discord.js';
import { getSlashDeployGuildIds } from '../../../blzbot-env';
import logger = require('../utils/logger');
import { commandPayloads, loadCommands } from './command-loader';
import { commands } from './registry';

/**
 * Anciennes commandes (économie / ranked / guildes / events / REBORN…) à retirer de Discord.
 * Les commandes de modération ne sont JAMAIS dans cette liste.
 */
export const OBSOLETE_COMMAND_NAMES = new Set([
    'bug',
    'bug-corriger',
    'compte-a-rebours',
    'maintenance',
    'panel-voc',
    'voc-panel',
    'setup-lobby',
    'stats-voc-panel',
    'music-panel',
    'musique',
    'panel',
    'quote',
    'crédit',
    'rang',
    'add-cadeau',
    'add-rubans',
    'admin',
    'admin-creer-guilde',
    'admin-economie',
    'admin-focus',
    'admin-roles',
    'arbre',
    'bonbons-daily',
    'bonbons-ouvrir',
    'boutique-halloween',
    'boutique-noël',
    'boutique-valentin',
    'cadeau-ouvrir',
    'calcul-amour',
    'collier',
    'creer-roles',
    'creerguilde',
    'daily',
    'daily-amour',
    'date',
    'deploy-slash',
    'diagnostic',
    'donner-bonbons',
    'donner-coeurs',
    'echange',
    'event',
    'event-état',
    'fantome',
    'force-rank-update',
    'force-tutoriel',
    'forcequestcomplete',
    'give-bonbons',
    'give-citrouilles',
    'give-coeurs',
    'giveaway',
    'grp',
    'guerre',
    'guilde',
    'guilde-admin',
    'guilde-admin-supprimer',
    'guilde-fix-all',
    'guilde-membre',
    'guilde-migration',
    'guilde-roles',
    'guilde-tools',
    'guilde-upgrade',
    'hacker-item',
    'halloween-boutique',
    'halloween-deploy',
    'halloween-event',
    'halloween-give',
    'halloween-profile',
    'halloween-quetes',
    'halloween-road',
    'inventaire',
    'itemindex',
    'liste-guildes',
    'marier',
    'marketplace',
    'membre',
    'money',
    'noel-profil',
    'parametres',
    'passeport',
    'ping',
    'prc',
    'preter-coeurs',
    'profil-ancien',
    'profil-guilde',
    'puits',
    'purge',
    'quetes',
    'quetes-guilde',
    'ranked',
    'reborn-ref',
    'rembourser',
    'rembourser-coeurs',
    'remove-cadeau',
    'remove-rubans',
    'reset-daily-membres',
    'reset-db',
    'reset-economie',
    'role-vip',
    'rubans',
    'salon-hacker',
    'separation',
    'server',
    'set-bonbons',
    'set-cadeau',
    'set-citrouilles',
    'set-rank',
    'set-rubans',
    'set-vip',
    'skill-points',
    'solde',
    'starss-preter',
    'temple',
    'toggle-top-quest',
    'tresorerie',
    'trophees',
    'use',
    'valentin-profil',
    'valeur',
    'warn-passeport',
    'xp'
]);

/**
 * Déploie les commandes niveau en GLOBAL (upsert par nom → ne touche pas aux commandes modération)
 * puis nettoie : anciennes commandes obsolètes (global + guildes) et doublons de guilde qui masqueraient les globales.
 */
export async function deployCommands(client: Client): Promise<void> {
    if (!commands.size) loadCommands();
    if (!client.isReady()) await new Promise<void>((resolve) => client.once('clientReady', () => resolve()));

    const expected = String(process.env.CLIENT_ID || '').trim();
    const appId = String(client.application?.id || '').trim();
    if (expected && appId && expected !== appId) {
        throw new Error(`BOT_TOKEN ≠ CLIENT_ID : application Discord=${appId}, .env CLIENT_ID=${expected}`);
    }

    const payloads = commandPayloads();
    const localNames = new Set(payloads.map((p) => p.name));
    const app = client.application!;
    const existing = await app.commands.fetch();
    let created = 0, updated = 0, skipped = 0, deleted = 0;
    const failures: string[] = [];

    for (const cmd of existing.values()) {
        if (!OBSOLETE_COMMAND_NAMES.has(cmd.name) || localNames.has(cmd.name)) continue;
        try {
            await cmd.delete();
            deleted++;
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            failures.push(`/${cmd.name} (suppression): ${message}`);
        }
    }

    for (const body of payloads) {
        try {
            const current = existing.find((c) => c.name === body.name);
            if (current && current.equals(body as never, true)) { skipped++; continue; }
            await app.commands.create(body as never);
            if (current) updated++; else created++;
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            failures.push(`/${body.name}: ${message}`);
        }
    }

    // Guildes : les anciennes commandes REBORN y étaient enregistrées et masquent les globales du même nom.
    const guildIds = (getSlashDeployGuildIds() as string[]).length ? (getSlashDeployGuildIds() as string[]) : [...client.guilds.cache.keys()];
    for (const gid of guildIds) {
        const guild = client.guilds.cache.get(gid) ?? (await client.guilds.fetch(gid).catch(() => null));
        if (!guild) continue;
        const gcmds = await guild.commands.fetch().catch(() => null);
        if (!gcmds) continue;
        for (const cmd of gcmds.values()) {
            if (OBSOLETE_COMMAND_NAMES.has(cmd.name) || localNames.has(cmd.name)) {
                await cmd.delete().catch(() => null);
                deleted++;
            }
        }
    }

    logger.info(`[niveau/deploy] ${payloads.length} commandes · +${created} ~${updated} =${skipped} · ${deleted} ancienne(s) supprimée(s)`);
    if (failures.length) throw new Error(`Déploiement incomplet : ${failures.join(' ; ')}`);
}
