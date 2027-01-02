# BLZ Protect

Bot Discord séparé dédié uniquement à l'anti-raid.

## Fonctionnalités conservées

- Détection des joins suspects
- Détection du flood et des messages répétés
- Lockdown anti-raid
- Gestion des incidents et des raiders détectés
- Commande `/antiraid`

## Démarrage

```bash
npm run protect:install
npm run protect:start
```

## Déploiement des commandes

```bash
npm run protect:deploy
```

Configure `ANTI_RAID_BOT_TOKEN` et `ANTI_RAID_CLIENT_ID`, ou utilise les variables
génériques `BOT_TOKEN` et `DISCORD_CLIENT_ID`.
