# Systèmes du bot niveau (TypeScript, 100 % Components V2)

Tout le code du bot principal est dans `niveau/src/` et ne contient **aucun embed** : chaque message est un **Container** (Components V2) via `ui/containers.ts`.
Les valeurs d'équilibrage sont dans des fichiers de config (`config/ranks.ts`, `services/quests/definitions.ts`, `services/noel/config.ts`) : on ne touche pas à la logique pour rééquilibrer.

## Arborescence

| Dossier | Rôle |
|---|---|
| `config/` | `env.ts` (variables d'environnement), `ranks.ts` (rangs, XP par niveau, conditions de passage) |
| `database/` | `schema.ts` (tables), `database.ts` (SQLite `blzbot.v2.sqlite`, WAL) |
| `services/` | logique métier : `progression`, `economy`, `streak`, `groups`, `activity`, `quests/`, `noel/`, `tempvoice/`, `minigames`, `notify`, `roles`, `bus` |
| `commands/` | slash commands (un fichier = une commande, chargées automatiquement) |
| `components/` | boutons / modals / menus sans commande associée (panneau Temp Voice) |
| `events/` | `messageCreate`, `messageReactionAdd`, `voiceStateUpdate`, `interactionCreate` |
| `render/` | images canvas : profil, carte des rangs, calendrier de l'Avent |
| `ui/` | `containers.ts` : `card()`, `v2()`, `v2Edit()`, `ok()`, `fail()` — la seule façon d'envoyer un message |
| `loader/` | chargement des commandes + composants, déploiement slash, registre |
| `utils/` | `insider-access.ts` (mode Insider), `logger.ts`, `time.ts`, `discord.ts` |

## Règles Components V2 à respecter

- Un message V2 n'a **ni `content` ni `embeds`** ; le flag `IsComponentsV2` est renvoyé à chaque reply / update / edit (c'est ce que fait `v2()` / `v2Edit()`).
- 40 composants maximum et 4 000 caractères de texte par message : le test `npm test` vérifie les vues principales.
- Les mentions ne notifient pas par défaut (`allowedMentions: { parse: [] }`), sauf si on passe `mentions: [id]`.

## Flux d'activité

`messageCreate` → `services/activity.ts` → XP / starss (multiplicateurs : boost X2 × bonus de groupe) → streak → quêtes → TP de groupe → Noël.
Le vocal est calculé par un tick de 60 s qui lit l'état des salons vocaux (robuste aux redémarrages).
`services/bus.ts` relie les modules sans imports circulaires (`levelUp`, `rankUp`, `questDone`, `minigameWin`).

## Progression

- Niveau 1 à 5 : 10, 20, 30, 40, 50 XP ; ensuite palier par palier (voir `config/ranks.ts`).
- Au dernier niveau d'un rang, la barre est pleine et le joueur est **bloqué** : l'XP d'activité est perdue, l'XP de récompense est mise de côté (`pending_xp`) puis créditée au passage de rang.
- Passage de rang : `/profil` → bouton ⬆️ (paye les starss, vérifie les conditions).

## Temp Voice

- Rejoindre le lobby (`PRIVATE_ROOM_LOBBY_CHANNEL_ID`) crée un salon dans `PRIVATE_ROOM_CATEGORY_ID` et y déplace le membre. Le lobby est créé / réparé tout seul au démarrage.
- Un seul panneau Container est posté dans le chat du vocal : Renommer, Limite, Verrouiller, Autoriser, Exclure, Transférer, Supprimer. **Aucune commande.**
- Le nom choisi est mémorisé par joueur. Salon vide = supprimé. Si le propriétaire part, la propriété passe au membre suivant.
- Registre en base (`tempvoice_rooms`) : les salons sont retrouvés après un redémarrage.

## Event Noël

- Début : variable `NOEL_START` (jour 1) — 24 jours, distribution des étoiles le jour 25.
- Quêtes communes : `services/noel/config.ts` (`COMMON_QUESTS`), évaluées en continu ; fin de journée pour les quêtes « limite » / « % réactions ».
- Le salon `NOEL_COMMON_CHANNEL` affiche un message de progression par jour (édité toutes les 30 s).
- Admin : `/noel-admin` (état, étoiles, tick, distribution, reset).

## Mode Insider

Inchangé : `npm run dev` + `.insider.env`, bases isolées, `/insiders`. Voir `README.md`.
