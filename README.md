# BLZbot

Bot Discord du serveur communautaire du YouTubeur **[BLZstarss](https://www.youtube.com/@BLZstarss)**.

Il assure la **modération**, la **progression** (niveaux + rangs, quêtes, succès, groupes, économie en starss), des **événements** saisonniers (Noël) et d’autres modules autour de la communauté.

Le bot « niveau » est écrit en **TypeScript** (exécuté via `tsx`, aucune étape de build). Voir `doc/SYSTEMES.md`.

---

## Liens

- **Chaîne YouTube :** [BLZstarss](https://www.youtube.com/@BLZstarss)

---

*Code publié à titre informatif pour la communauté. Ce dépôt n’est pas fourni comme guide pour héberger ou recopier le bot ailleurs ; l’exploitation officielle concerne le serveur associé à BLZstarss.*

## Bot BLZ Insider (développement)

Le bot Insider se lance indépendamment du bot principal avec `npm run dev`. Il utilise
`.insider.env` (à créer depuis `.insider.env.example`) pour son token, son serveur, ses
salons et ses autres variables. Le fichier `.env` principal n’est pas chargé dans ce mode.
Le mode watch redémarre le bot quand un fichier `.ts` / `.js` chargé est modifié.
Les bases SQLite sont elles aussi isolées et persistées dans
`niveau/src/database/insider` ; elles ne sont pas recréées à chaque redémarrage. L’emplacement
peut être changé avec `BLZ_INSIDER_DATABASE_DIR` dans `.insider.env`.

Les commandes, autocomplétions, boutons, menus, modals (y compris ceux gérés par des
collectors) et messages sont réservés aux IDs présents dans
`niveau/data/insider-users.json`. Si le fichier n’existe pas, le démarrage le crée avec une
liste vide ; ajoute ensuite les IDs autorisés à `acceptedUserIds`, par exemple
`{"acceptedUserIds":["ID_DISCORD"]}`. La liste est relue à chaque action ; une liste invalide
bloque l’accès.

La commande `/insiders` n’est chargée et déployée qu’en mode Insider (`npm run dev`,
configuré avec `.insider.env`). Elle est réservée aux administrateurs déjà autorisés :
elle affiche la liste, permet de rechercher un membre, de l’ajouter avec le sélecteur
d’utilisateurs ou de le retirer avec le bouton situé à côté de son nom.

## Développement

- `npm run typecheck` : vérifie les types TypeScript (aucun build nécessaire pour lancer le bot).
- `npm test` : tests unitaires de la logique (rangs, progression, groupes, quêtes, streak, économie, Noël, mini-jeux).
- `npm run deploy:commands` : déploie les slash commands du bot niveau.
- `npm run migrate:legacy` : migration unique depuis l’ancienne base (préférences de nom des salons Temp Voice).
