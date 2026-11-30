# Décisions

Choix pris quand le cahier des charges laissait de la marge. Le plus simple qui respecte l'esprit : rapide, fun, juste.

## Dépendances

| Paquet                                                        | Pourquoi                                                                                            |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `express` 4                                                   | imposé ; fichiers statiques et quelques routes HTTP. La v4 a des types stables et largement connus. |
| `socket.io` 4                                                 | imposé ; temps réel avec repli long polling.                                                        |
| `zod` 3                                                       | imposé ; validation de chaque événement entrant.                                                    |
| `socket.io-client` (dev)                                      | client des tests d'intégration et bundlé dans le JS navigateur par esbuild (pas de CDN).            |
| `typescript`, `tsx` (dev)                                     | TypeScript strict ; `tsx` lance les sources en dev sans étape de compilation.                       |
| `esbuild` (dev)                                               | imposé ; bundle du client.                                                                          |
| `vitest` (dev)                                                | imposé ; tests unitaires et d'intégration.                                                          |
| `eslint`, `@eslint/js`, `typescript-eslint`, `prettier` (dev) | imposés ; qualité. `@eslint/js` est épinglé en 9 pour rester compatible avec ESLint 9.              |

Aucun `helmet` : les quatre en têtes de sécurité tiennent en quinze lignes dans `server/app.ts`.

## Étape 1

- **Création puis entrée en deux temps.** L'accueil crée le salon (`room:create`), reçoit un jeton, puis ouvre `/s/CODE`. La page du salon entre avec ce jeton (`room:join`). Une seule logique d'entrée sert à la création, au lien direct et à la reconnexion. La place du créateur est réservée 60 s.
- **Jeton par onglet** (`sessionStorage`), pseudo et avatar par appareil (`localStorage`), comme demandé. Conséquence : deux onglets du même navigateur sont deux joueurs. La gestion du double onglet avec le même jeton arrive à l'étape 3.
- **Identifiant public séparé du jeton.** Les autres joueurs voient un identifiant aléatoire de 64 bits, jamais le jeton.
- **Pseudo unique sans tenir compte de la casse** : « alice » rejoint un salon où « Alice » est déjà là et devient « alice2 ».
- **Codes bloqués** : liste de codes entiers et de fragments (« FDP », « SEX »…) refusés n'importe où dans le code. L'alphabet sans I, O, L élimine déjà beaucoup de mots.
- **Déconnexion** : le joueur reste grisé 60 s puis est retiré. Le transfert d'hôte après 30 s d'absence arrive à l'étape 3 ; pour l'instant l'hôte change seulement quand il quitte vraiment ou est retiré.
- **Salons publics** : la liste publique sur l'accueil viendra avec les paramètres de l'hôte (étape 8). Tous les salons sont privés pour l'instant.
- **Un seul serveur.** Les salons vivent en mémoire d'un seul processus. Pour passer à plusieurs serveurs, il faudrait un adaptateur Socket.IO (Redis) et un routage par code de salon. Pas utile pour un jeu entre potes, donc non fait.

## Étape 2 (Éclair jouable)

- **Partie lancée par l'hôte** avec ses réglages : nombre de questions (5 à 30), temps (10 à 30 s), difficulté, thèmes (aucun coché = tous). Les réglages sont validés par Zod et seuls les choix du tableau 4.4 passent. 5 questions est ajouté aux choix pour une partie éclair.
- **Arrivée en cours de partie** : le joueur entre avec 0 point et joue dès la question suivante. Plus simple qu'un statut spectateur, qui viendra avec l'étape 7.
- **Fin de question** quand tous les joueurs connectés ont trouvé, ou au temps écoulé. Un joueur déconnecté ne bloque pas.
- **Tirage** : thèmes alternés pour varier, questions des 3 dernières parties du salon évitées tant qu'il en reste assez ; si les filtres sont trop stricts, on élargit d'abord aux questions récentes, puis aux autres difficultés.
- **Banque** : les questions sont écrites dans `scripts/banque/t_*.py` (une ligne par question, source Wikipédia) puis générées en JSON par `python3 scripts/banque/build.py`. Les tests vérifient que chaque réponse est acceptée, que chaque refus est refusé, et qu'aucune question n'est en double.
- **Horloge** : chaque état porte `now` (heure serveur) ; le client en déduit l'écart et affiche le minuteur d'après `endsAt`. La correction fine par ping viendra avec l'étape 3.

## Images, propositions, design

- **Drapeaux dessinés en SVG** par `scripts/drapeaux/dessiner.py` (motifs du domaine public). Les noms de fichiers sont opaques (empreinte) pour que l'adresse de l'image ne donne pas la réponse ; un test le vérifie.
- **Photos (monuments, tableaux, animaux)** : `scripts/images/fetch.py` prend l'image principale de la page Wikipédia indiquée dans `scripts/images/liste.py` (ou un fichier Commons choisi), ne garde que les licences libres (CC0, CC BY, CC BY-SA, domaine public) et enregistre l'auteur et la licence dans `scripts/images/credits.json`. Ils s'affichent à la révélation. Les fichiers s'appellent `p-<empreinte>.webp` pour ne rien dévoiler. Le script se présente à Wikimedia comme `CabocheBot/1.0 (https://caboche.jimmybomy.fr)` et fait une requête à la fois avec une pause. Le réseau de travail de Claude ne joint pas Wikimedia, d'où l'Action « Photos Wikimedia » (lancement à la main) qui télécharge et pousse le résultat sur la branche. Chaque photo a été regardée avant d'entrer dans la banque : le Burj Khalifa (photo prise du sommet) et le viaduc de Millau (image non libre) ont été écartés.
- **Propositions de questions** : page `/proposer` (5 envois par 10 minutes et par adresse), relecture sur `/admin`. Le mot de passe n'est pas dans le dépôt, seulement son empreinte scrypt (`config.adminHash`, remplaçable par `CABOCHE_ADMIN_HASH`). Une proposition acceptée entre dans la banque tout de suite. Fichier `suggestions.json` dans `CABOCHE_DATA_DIR` (`/var/lib/caboche` en ligne, via `StateDirectory`).
- **Design « table de jeu »** : Atkinson Hyperlegible (lisibilité) et Bricolage Grotesque, servies par le serveur, licences OFL dans `client/fonts`.

## Jamais les mêmes questions

- Chaque appareil garde la liste des questions déjà vues (localStorage, 3 000 au plus) et l'envoie en rejoignant un salon. Les identifiants ne disent rien des réponses.
- Le salon garde toutes les questions jouées depuis sa création.
- Le tirage classe les questions par paliers : jamais vues d'abord, puis vues par un joueur, puis jouées dans le salon ; à vue égale, le bon niveau passe avant. Les thèmes alternent dans chaque palier. Une partie reste complète même quand la banque est épuisée.

## Refonte visuelle « table de jeu »

- Chaque thème est une famille de cartes : une couleur et un pictogramme dessinés pour Caboche (`client/js/themes.js`). La couleur n'est jamais seule : le nom et le pictogramme l'accompagnent. Le texte reste encre foncée sur ces couleurs claires (contraste AAA).
- Accueil : trois vraies cartes de la banque en éventail, distribuées une seule fois. Choix du pion par de vrais boutons radio dessinés en cases (clavier et lecteur d'écran d'office).
- Carte question : bandeau de la famille, mèche qui se consume avec une étincelle, rouge sur les 5 dernières secondes (chiffre compris). Révélation : verso dans la couleur de la famille.
- Podium centré, couronne pour le premier, une seule pluie de confettis aux couleurs des pions. Tout mouvement est coupé si le système demande moins d'animations.
