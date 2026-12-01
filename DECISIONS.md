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

## Tables ouvertes et classement

- **Table ouverte** : l'hôte coche « Table ouverte » dans les réglages (privé par défaut, comme prévu en 4.1). L'accueil liste les tables ouvertes qui ont au moins un joueur connecté et de la place, rafraîchie toutes les 8 s quand l'onglet est visible. On peut entrer en pleine partie : on démarre à 0 point.
- **Sortir un joueur** : indispensable dès qu'un salon est ouvert à des inconnus. Deux appuis (« Sortir » puis « Sûr ? ») pour éviter les erreurs. Le joueur ne peut plus revenir ni avec son jeton ni depuis le même appareil (clé de classement). Contournable en vidant son navigateur : c'est un frein, pas un bannissement.
- **Pseudos publics** : les pseudos sont déjà limités aux lettres et chiffres ; sur l'accueil et le classement, une petite liste d'insultes (déguisements 0/1/3/4/5 compris) les remplace par « Pseudo masqué ». Les mots courts ne sont refusés qu'entiers, pour ne pas toucher « Computer » ou « Dickens ».
- **Classement sans compte** : chaque appareil reçoit un identifiant secret de 128 bits (`localStorage`, `caboche:joueur`) envoyé en rejoignant un salon. Le serveur n'en garde qu'une empreinte SHA-256 tronquée ; ni l'identifiant ni l'empreinte ne sont publiés. Les statistiques vivent dans `stats.json` (`CABOCHE_DATA_DIR`), comme les propositions. Pas de base de données, pas de donnée personnelle au-delà du pseudo.
- **Limites assumées** : les statistiques sont liées à un appareil et à un navigateur. Vider le navigateur, changer de téléphone ou jouer en navigation privée repart de zéro. Si un jour il faut les garder entre appareils, il faudra de vrais comptes (ou un code de récupération à recopier).
- **Ce qui compte** : seulement une partie arrivée au podium, avec au moins deux appareils différents qui ont tenté au moins une réponse. Deux onglets du même appareil comptent pour un. Au plus 40 parties comptées par heure et par appareil. Une victoire, c'est la 1re place avec plus de 0 point. Le temps de jeu est la durée de la partie, du compte à rebours au podium.
- **Triche possible** : deux navigateurs sur le même ordinateur font deux « appareils ». On l'accepte : c'est un classement entre potes, pas une compétition à enjeu.
- **Classements** : victoires (par défaut), parties, temps de jeu, bonnes réponses, points. Ex aequo au même rang ; les lignes à zéro ne sont pas listées. 100 premiers affichés, plus la fiche du joueur sur cet appareil avec son rang.

## Logo

- **La carte** : une carte du jeu, penchée, bandeau moutarde, un grand C à l'encre et l'ombre portée dure du site. C'est l'objet central de Caboche (les cartes de l'accueil et des questions) et la seule piste testée qui reste lisible à 16 px dans un onglet. Écartées : un C avec un pion moutarde (ressemble à un « G » en petit) et un mini éventail de trois cartes (illisible en favicon).
- Le mot « Caboche » garde Bricolage Grotesque 800 et son ombre, comme avant : on ajoute une marque, on ne change pas l'identité.
- Les SVG sont générés par `scripts/logo/dessiner.py` : les lettres y sont converties en tracés, donc le favicon et `logo.svg` s'affichent pareil sans la police. Les PNG, `favicon.ico` et `og.jpg` sont tirés par `scripts/logo/rendre.mjs` (Playwright, hors de `npm run check`) et versionnés.
- Favicon sur fond tapis (lisible sur les onglets clairs et sombres). Icônes d'application en carré plein : le téléphone arrondit lui-même, et la carte tient dans la zone sûre des icônes « maskable ».
- `og.jpg` refaite dans le style « table de jeu » : l'ancienne datait du premier design (fond noir, autre police).

## Chat et réponses visibles

- **Les réponses fausses se voient** : demande de Jimmy, et ça change la règle d'origine (5.1 disait « les essais ratés sont visibles par leur auteur seulement »). Chaque joueur voit, sous le nom des autres dans le classement, leur dernier essai barré, en direct. Sur téléphone, où le classement est sous la carte, les trois derniers essais des autres défilent aussi sous le champ de réponse. C'est ce qui fait rire (« Lyon ? sérieux ? ») et ça donne des indices, comme à une vraie table.
- **Ce qui reste caché pendant la question** : une bonne réponse (on voit seulement « trouvé »), un « Presque ! », et une réponse fausse qui contient la bonne (« Paris Texas » pour « Paris ») ou qui en est trop proche (moins de 1 faute pour une réponse de moins de 4 lettres, sinon tolérance + 2 fautes ou 40 % des lettres). Ces essais s'affichent « réponse cachée ». Sinon les autres n'auraient qu'à corriger l'orthographe. Le test anti-fuite vérifie qu'aucun paquet ne contient la réponse, même en minuscules.
- **À la révélation**, tout le monde voit le dernier essai de chacun, bonnes réponses comprises.
- **Chat** : un seul fil par salon, dans le salon d'attente comme en partie (la même zone est déplacée, le message en cours de frappe ne se perd pas). 200 caractères, espaces et caractères de contrôle nettoyés, affiché en texte brut (`textContent`, jamais de HTML). Au plus 5 messages par 10 s et un toutes les 0,6 s par joueur. Les 50 derniers messages sont gardés en mémoire et renvoyés à qui arrive ou revient.
- **Pas de réponse dans le chat** : pendant une question, un message dont un groupe de mots serait accepté comme bonne réponse est refusé (« Pas de réponse dans le chat pendant la question. »). Hors question, tout passe.
- **Filtre** : la liste d'insultes des pseudos masque les mots fautifs par des points (« ••••••• »), dans le chat et dans les réponses affichées. « Merde » et « putain » restent : c'est un jeu entre potes, on masque les insultes, pas les jurons.
- **Hôte** : « Couper le chat » d'un joueur depuis la liste du salon ou directement sur un de ses messages, et « Rendre le chat ». Un joueur coupé voit son champ grisé et la raison. Pas de chat spectateurs : les spectateurs n'existent pas encore.

## Deuxième passe de design

- **La partie se joue sur un tapis.** Sur ordinateur, la zone de jeu est un tapis de feutre cousu (couture en pointillés) et la carte est posée sur une pioche de deux dos de carte. Le podium se joue à même le tapis. Avant, la carte flottait en haut d'un grand écran vide.
- **Téléphone : on voit les autres sans quitter la question.** Le classement devient une rangée de pions au-dessus de la carte (rang, pseudo, dernière réponse, score), qui défile si la table est grande. Avant, il était sous le champ de réponse, donc caché par le clavier. Le bandeau des réponses sous le champ fait doublon et disparaît sur téléphone.
- **En-tête compact en partie sur téléphone** : marque, code, Aa et Son sur une seule ligne. Le lien se copie depuis le salon.
- **Tampon « Trouvé »** posé de travers sur la carte, avec les points et le rang. La phrase « Trouvé ! +136 points… » reste pour les lecteurs d'écran.
- **Scores vivants** : les scores défilent jusqu'à leur nouvelle valeur, le gain s'affiche à côté, les lignes glissent quand le classement change. Rien ne bouge si le système demande moins d'animations.
- **Plus de pause classement.** L'entracte toutes les 5 questions est retiré à la demande de JIMMY : les questions s'enchaînent, le classement reste visible à côté de la carte (ou en rangée de pions sur téléphone).
- **Sons fabriqués dans le navigateur** (Web Audio), sans fichier à charger ni licence à gérer : carte posée, toc du décompte et des 5 dernières secondes, clochette quand on trouve, son sourd quand c'est faux, deux notes hésitantes pour « Presque ! », roulement et fanfare au podium. Son actif par défaut, bouton Son dans l'en-tête, choix gardé sur l'appareil (`caboche.son`). Les navigateurs n'ouvrent le son qu'après un premier geste, ce qui tombe bien : on a forcément cliqué pour entrer.
- **Salon** : le code est imprimé sur un grand ticket avec le bouton « Copier le lien d'invitation », c'est la chose qu'on partage. Les réglages (questions, temps, difficulté) sont des cases à toucher au lieu de listes déroulantes : un appui au lieu de deux, et l'invité voit d'un coup d'œil le choix de l'hôte. Ce sont de vrais boutons radio, donc clavier et lecteur d'écran fonctionnent d'office.
- **Accueil sur téléphone** : éventail et aperçu du pion réduits, « Créer un salon » remonte de près d'un écran.

## Pions à composer et podium

- **Pas de photo de profil.** Dans une table ouverte, n'importe qui pourrait montrer n'importe quelle image à des inconnus, et il faudrait stocker, recadrer et modérer ces images. À la place, chacun compose son pion : forme, couleur, yeux, bouche et accessoire, dessinés en SVG pour Caboche (`client/js/avatar.js`). Plus de 9 000 combinaisons, rien à modérer, le même trait d'encre partout.
- **Compatible avec les anciens pions.** Les champs `eyes`, `mouth` et `extra` sont facultatifs côté serveur. Un pion sans visage reçoit des yeux en points et un sourire, sans accessoire : il garde sa forme et sa couleur.
- **L'atelier du pion** : un grand aperçu, un bouton « Au hasard », des onglets (forme, couleur, yeux, bouche, accessoire) et une rangée de cases où chaque case montre le pion avec ce choix. Onglets au clavier (flèches), vrais boutons radio dans chaque onglet.
- **Podium final mis en scène** : la 3e marche monte, puis la 2e, roulement de tambour, puis le 1er monte sous un projecteur, la couronne tombe, des rayons tournent lentement derrière lui et les confettis partent. Les points grimpent de zéro. Pseudos et points sur des étiquettes en papier. Rien ne bouge si le système demande moins d'animations, et le son se coupe avec le bouton Son.

## Réponses exactes

- **Plus aucune faute de frappe acceptée** (demande de JIMMY : « réponse exacte, pas de marge de manœuvre »). « Biatlon » ou « Canbera » ne rapportent plus de point. Avant, 1 ou 2 fautes passaient selon la longueur, ce qui a fini par accepter « triathlon » pour Biathlon.
- **Ce qui reste toléré, parce que ce n'est pas une faute** : majuscules, accents, espaces, ponctuation, articles en tête (« la tour Eiffel » = « Tour Eiffel »), chiffres en lettres ou en romain (« huit » = 8, « Louis 14 » = « Louis XIV »), les alias listés dans la question (« Écosse », « Eiffel ») et le nom de famille seul quand la question l'autorise.
- **« Presque ! » reste**, comme simple indice : une réponse à une ou deux fautes près l'affiche et compte comme un essai raté. Jamais pour une saisie qui est la réponse d'une autre question (« triathlon »).
- **Le chat** bloque aussi les messages qui donneraient la réponse avec une faute (« c'est pari »).
- **Pluriels et accords ne sont pas des fautes** (précision de JIMMY) : « pyramide » = « pyramides », « cheval » = « chevaux », « bleues » = « bleu ». Le e du féminin peut être ajouté mais pas oublié, sinon « Zidan » passerait pour « Zidane ». Les mots qu'un s, un x ou un e change en un autre mot restent faux : « reine » pour « rein », « France » pour « franc », « Rennes » pour « renne », « Marx » pour « Mars »… La liste `FAUX_AMIS` du matcher a été faite en comparant toutes les réponses de la banque entre elles : à revoir quand on ajoute des réponses.

## Audit des réponses (JIMMY : « vérifie tout »)

Chaque réponse de la banque a été retapée de plusieurs façons naturelles par un script (minuscules, sans accents, sans trait d'union ni apostrophe, St/Mt, ordinaux en chiffres ou en lettres, article devant). Ce qui était refusé à tort est maintenant accepté :

- **Ordinaux** : « François Ier », « François 1er », « François premier », « François I » et « François 1 » sont la même réponse. Pareil pour second/deuxième/IIe/2e, « dix-neuvième siècle » = « XIXe siècle ». À l'affichage, l'ordinal passe en exposant (« Iᵉʳ ») pour ne plus se lire « ler ».
- **Abréviations** : St = Saint, Ste = Sainte, Mt = Mont. Apostrophe oubliée (« labeille ») et mots collés (« pontneuf ») passent. Deux nombres ne se collent jamais (« 12 » n'est pas « 1/2 »).
- **Noms de personnes** : une petite faute passe (1 lettre, 2 pour un nom complet de plus de 10 lettres), avec la première lettre juste, sauf si la saisie est la réponse d'une autre question ou plus proche d'un refus. Une question est marquée `person` si elle a `lastNameOk` ou si son énoncé demande une personne (« Qui… », « Quel peintre… »). Le reste reste exact (choix de JIMMY).
- **Mot générique facultatif** : si l'énoncé dit déjà « musée », « château », « lac »…, la partie distinctive suffit (« Arthur Rimbaud » pour « Musée Arthur Rimbaud »). Sur une photo « Quel est ce monument ? », le lieu suffit (« Reims » pour « Cathédrale de Reims »). Vérifié sans doublon entre deux monuments.

## Questions déjà vues qui revenaient

- **Cause** : le serveur coupait tout message de plus de 2 Ko. Or l'entrée dans un salon envoie la liste des questions vues sur l'appareil (environ 10 octets par question). Après une quinzaine de parties, la liste dépassait 2 Ko : la connexion était coupée et reprise en boucle. La mémoire anti-répétition ne servait donc plus au moment où elle comptait. Limite portée à 160 Ko (3 000 identifiants au plus).
- **Mémoire côté serveur par pseudo** (`vues.json` dans le dossier de données), en plus de celle de l'appareil : un autre navigateur, la navigation privée ou une source de stream retrouvent quand même des questions neuves. Deux joueurs au même pseudo partagent cette mémoire ; au pire, ils voient d'autres questions.

## Thème Ardennes moins fréquent (2026-12-01)

JIMMY trouvait qu'il tombait trop de questions sur les Ardennes. Le tirage équilibre les thèmes, donc un petit thème local sortait autant que Pays ou Histoire. Les thèmes de `RARE_THEMES` (Game.ts, pour l'instant `ardennes`) comptent double et démarrent avec un retard aléatoire : ils sortent dans environ une partie sur trois, une fois au plus quand d'autres thèmes sont joués. Choisis seuls, ils sont tirés normalement.

## Connexion perdue en pleine partie (01/12)

- Cause du gel signalé par JIMMY (écran resté sur une révélation pendant que les autres jouaient) : une connexion morte sans prévenir n'était repérée qu'après 45 s (battement Socket.IO par défaut), sans rien afficher. Battement ramené à 8 s + 7 s.
- Le client surveille l'état : si la phase aurait dû changer depuis 3,5 s, ou au retour sur l'onglet, il redemande l'état complet (`room:sync`) ; sans réponse en 3 s, il ouvre une connexion neuve et se rassoit à sa place.
- Pendant la coupure, un mot « La table ne répond plus » est posé sur la carte grisée.
- Serveur : la coupure tardive d'une ancienne connexion ne fait plus passer pour absent (puis retirer) un joueur déjà revenu sur une nouvelle.
