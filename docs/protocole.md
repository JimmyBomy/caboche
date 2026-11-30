# Protocole Socket.IO

Tous les événements client vers serveur sont validés par Zod (`server/net/events.ts`). Un message invalide reçoit `{ ok: false, error: 'invalid_payload' }` et n'a aucun effet. Un paquet de plus de 2 Ko coupe la connexion.

Chaque requête du client attend un accusé de réception : `{ ok: true, ... }` ou `{ ok: false, error }`.

## Client vers serveur

### `room:create`

```ts
{ nickname: string, avatar: { shape, color, eyes?, mouth?, extra? } }
// → { ok: true, code: 'ABCD', token: string }
```

Crée le salon et réserve une place (hôte) au créateur pendant 60 s. Ne fait pas entrer le socket dans le salon : la page `/s/ABCD` le fait avec `room:join` et le jeton.

### `room:join`

```ts
{ code: string, nickname: string, avatar: { shape, color, eyes?, mouth?, extra? }, token?: string }
// → { ok: true, you: string, token: string, snapshot: RoomSnapshot }
```

Avec un jeton connu du salon : reprend la place existante (pseudo, rôle). Sinon : nouvelle place.
Erreurs : `room_not_found`, `room_full`, `nickname_length`, `nickname_chars`, `already_in_room`.

### `room:leave`

```ts
{
}
// → { ok: true }
```

Libère la place tout de suite.

### `room:visibility` (hôte)

```ts
{
  isPublic: boolean;
}
// → { ok: true }
```

Ouvre ou ferme la table : un salon ouvert apparaît sur l'accueil (`GET /api/rooms`).

### `room:kick` (hôte)

```ts
{
  id: string;
} // identifiant public du joueur
// → { ok: true } | { ok: false, error: 'not_host' | 'not_found' }
```

Le joueur reçoit `room:kicked` et ne peut plus revenir (`room:join` répond `kicked`).

`room:join` accepte aussi `player` : identifiant secret de l'appareil (22 caractères), pour le classement. Sa réponse contient `chat` : les 50 derniers messages du salon.

### `room:mute` (hôte)

```ts
{ id: string, muted: boolean }
// → { ok: true } | { ok: false, error: 'not_host' | 'not_found' }
```

Coupe ou rend le chat d'un joueur. `room:state` indique `muted` pour chaque joueur.

### `chat:send`

```ts
{
  text: string;
} // 200 caractères gardés après nettoyage
// → { ok: true } | { ok: false, error: 'muted' | 'chat_empty' | 'chat_too_fast' | 'chat_spoiler' }
```

Au plus 5 messages par 10 s, un toutes les 0,6 s. Pendant une question, un message qui contient la bonne réponse est refusé (`chat_spoiler`). Les insultes sont masquées par des points.

## Serveur vers client

### `room:state`

Instantané complet, envoyé à tout le salon à chaque changement.

```ts
{
  code: string,
  hostId: string | null,
  maxPlayers: number,
  players: { id, nickname, avatar, isHost, connected, muted }[]
}
```

### `chat:message`

```ts
{ n: number, from: string, nickname, avatar, text: string, at: number }
```

Un nouveau message du chat, envoyé à tout le salon.

### `game:state` : `guesses`

Pendant la question et la révélation, le dernier essai de chaque joueur :
`{ id, text: string | null, verdict: 'wrong' | 'close' | 'correct', tries, at }[]`.
Pendant la question, `text` vaut `null` pour une bonne réponse, un « Presque ! » et une réponse fausse trop proche de la bonne. À la révélation, tous les textes sont donnés.

## HTTP

- `GET /s/ABCD` : page du salon.
- `GET /api/rooms/ABCD` : `200 { exists: true, players, maxPlayers }` ou `404`.
- `GET /api/rooms` : tables ouvertes `{ rooms: { code, host, players, maxPlayers, playing, round, rounds, difficulty, themes }[] }`.
- `GET /api/classement?par=victoires|parties|temps|bonnes|points` : `{ by, totals, lines }`.
- `POST /api/classement/moi` `{ player }` : la fiche de cet appareil et ses rangs, ou `me: null`.
- `GET /classement` : page du classement.

Valeurs d'avatar : formes `rond`, `carre`, `triangle`, `losange`, `etoile`, `goutte` ; couleurs `braise`, `moutarde`, `menthe`, `lagon`, `prune`, `craie`.
Champs facultatifs du pion (un ancien client peut les omettre) : `eyes` parmi `points`, `ronds`, `rieurs`, `clin`, `mi-clos`, `coeurs` ; `mouth` parmi `sourire`, `rire`, `oh`, `langue`, `moue`, `dents` ; `extra` parmi `aucun`, `lunettes`, `moustache`, `beret`, `casquette`, `noeud`, `antennes`.
