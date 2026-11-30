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
