# Caboche

<img src="client/img/logo.svg" alt="Caboche" width="320">

Jeu de culture générale multijoueur en direct, entre potes, dans le navigateur. Sans compte, sur ordinateur et téléphone.

> État : **étape 1 sur 12** (socle). On crée un salon, on partage le code ou le lien, la liste des joueurs se met à jour en direct. Pas encore de questions.

## Lancer en local

Il faut Node.js 22 ou plus récent.

```bash
npm install
npm run dev
```

Puis ouvre http://localhost:3000. Pour tester à plusieurs sur la même machine, ouvre une fenêtre de navigation privée ou un autre navigateur : le jeton de session est rangé par onglet.

Depuis un téléphone sur le même wifi : http://IP-DE-TON-PC:3000.

## Commandes

| Commande         | Rôle                                                                                |
| ---------------- | ----------------------------------------------------------------------------------- |
| `npm run dev`    | compile le client et lance le serveur avec rechargement auto                        |
| `npm run build`  | compile le client (`dist/client`) et le serveur (`dist/server`)                     |
| `npm start`      | lance la version compilée (`PORT` et `HOST` réglables)                              |
| `npm run check`  | lint + Prettier + types + build client + tests (doit être vert avant chaque commit) |
| `npm test`       | tests unitaires et d'intégration (Vitest)                                           |
| `npm run format` | reformate tout avec Prettier                                                        |

## Ce qui marche (étape 1)

- Accueil : pseudo, avatar (forme + couleur mémorisées), « Créer un salon », « Code du salon » + « Rejoindre ».
- Code de 4 lettres sans I, O, L, sans mots grossiers, unique.
- Lien direct `/s/ABCD` qui demande seulement le pseudo si besoin.
- Liste des joueurs en direct, hôte = créateur, passage de l'hôte au plus ancien s'il quitte.
- Pseudo validé (2 à 16 caractères, pas d'emoji), suffixe « 2 » si déjà pris.
- Jeton de session 128 bits en `sessionStorage` : recharger la page ou perdre le réseau garde la place 60 s.
- Salon vide détruit après 60 s. 16 joueurs maximum.
- Tables ouvertes : l'hôte rend son salon public, l'accueil le liste, on le rejoint en un clic. L'hôte peut sortir un joueur.
- Chat dans le salon et en partie (200 caractères, débit limité, insultes masquées, pas de réponse pendant une question, l'hôte peut couper le chat d'un joueur).
- Pendant une question, chacun voit les réponses fausses des autres sous leur nom ; les bonnes et celles trop proches restent cachées jusqu'à la révélation.
- Partie sur un tapis cousu : pioche, tampon « Trouvé », scores qui défilent, classement qui se réordonne, questions enchaînées sans pause, podium mis en scène. Sur téléphone, rangée de pions au-dessus de la carte.
- Sons dessinés dans le navigateur (carte posée, décompte, bonne et mauvaise réponse, fanfare), bouton Son mémorisé sur l'appareil.
- Classement sur `/classement` (victoires, parties, temps de jeu, bonnes réponses, points), sans compte : un identifiant par appareil, statistiques dans `stats.json`.
- Tous les événements entrants validés avec Zod, paquets limités à 2 Ko, en têtes de sécurité (CSP stricte, etc.).

## Organisation

Voir la section 15 du cahier des charges. Points clés :

- `server/rooms/Room.ts` : un salon, sans réseau ni minuteur.
- `server/rooms/chat.ts` : règles du chat (nettoyage, débit, réponse bloquée).
- `server/rooms/RoomManager.ts` : création, codes, nettoyage (minuteurs injectables pour les tests).
- `server/net/events.ts` : schémas Zod de tous les événements ; `docs/protocole.md` les décrit.
- `server/stats/` : classement (stockage, règles anti-triche, pseudos masqués).
- `client/` : HTML, CSS, JS sans framework, compilé par esbuild dans `dist/client`.
- `scripts/logo/` : le logo, le favicon et l'image de partage (`dessiner.py`, puis `rendre.mjs`).

Les choix techniques sont dans [DECISIONS.md](DECISIONS.md).

## Déployer

En ligne sur https://caboche.jimmybomy.fr. Les fichiers sont dans `deploy/` :

| Fichier              | Rôle                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `caboche.service`    | service systemd : `NODE_ENV=production`, port 3200 sur 127.0.0.1, redémarrage auto            |
| `nginx-caboche.conf` | nginx en reverse proxy, WebSocket (`Upgrade`, `Connection`, `proxy_read_timeout 3600s`)       |
| `mettre-a-jour.sh`   | `git pull`, `npm ci`, `npm run build`, redémarrage du service, puis vérifie que le jeu répond |

Sur le serveur, le code est dans `/srv/caboche/app` (utilisateur `caboche`) et Node 22 dans `/opt/node22`. Le DNS passe par Cloudflare (enregistrement A `caboche`, proxy activé) : Cloudflare gère le HTTPS côté joueurs, nginx a un certificat d'origine.

Pour mettre à jour : Actions du dépôt jimmybomy.fr > « Caboche (jeu en ligne) » > `mettre-a-jour`, ou en SSH :

```bash
sudo /srv/caboche/app/deploy/mettre-a-jour.sh
```
