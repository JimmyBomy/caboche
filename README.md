# Caboche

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
- Tous les événements entrants validés avec Zod, paquets limités à 2 Ko, en têtes de sécurité (CSP stricte, etc.).

## Organisation

Voir la section 15 du cahier des charges. Points clés :

- `server/rooms/Room.ts` : un salon, sans réseau ni minuteur.
- `server/rooms/RoomManager.ts` : création, codes, nettoyage (minuteurs injectables pour les tests).
- `server/net/events.ts` : schémas Zod de tous les événements ; `docs/protocole.md` les décrit.
- `client/` : HTML, CSS, JS sans framework, compilé par esbuild dans `dist/client`.

Les choix techniques sont dans [DECISIONS.md](DECISIONS.md).

## Déployer

Arrive à l'étape 12 (nginx, systemd, Cloudflare).
