import { randomBytes } from 'node:crypto';

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 16;

/** Lettres (accents compris), chiffres, `_` et `-`, mots séparés par un seul espace. */
const NICKNAME_PATTERN = /^[\p{L}\p{N}_-]+(?: [\p{L}\p{N}_-]+)*$/u;

export const AVATAR_SHAPES = ['rond', 'carre', 'triangle', 'losange', 'etoile', 'goutte'] as const;
export const AVATAR_COLORS = ['braise', 'moutarde', 'menthe', 'lagon', 'prune', 'craie'] as const;
/** Traits du visage et accessoire du pion. Facultatifs : les anciens pions restent valides. */
export const AVATAR_EYES = ['points', 'ronds', 'rieurs', 'clin', 'mi-clos', 'coeurs'] as const;
export const AVATAR_MOUTHS = ['sourire', 'rire', 'oh', 'langue', 'moue', 'dents'] as const;
export const AVATAR_EXTRAS = [
  'aucun',
  'lunettes',
  'moustache',
  'beret',
  'casquette',
  'noeud',
  'antennes',
] as const;
export type AvatarShape = (typeof AVATAR_SHAPES)[number];
export type AvatarColor = (typeof AVATAR_COLORS)[number];
export interface Avatar {
  shape: AvatarShape;
  color: AvatarColor;
  eyes?: (typeof AVATAR_EYES)[number];
  mouth?: (typeof AVATAR_MOUTHS)[number];
  extra?: (typeof AVATAR_EXTRAS)[number];
}

export type NicknameError = 'nickname_length' | 'nickname_chars';

/** Nettoie les espaces autour et en double, sans corriger le reste. */
export function cleanNickname(raw: string): string {
  return raw.normalize('NFC').trim().replace(/\s+/g, ' ');
}

export function validateNickname(nickname: string): NicknameError | null {
  const length = [...nickname].length;
  if (length < NICKNAME_MIN || length > NICKNAME_MAX) return 'nickname_length';
  if (!NICKNAME_PATTERN.test(nickname)) return 'nickname_chars';
  return null;
}

/** Rend un pseudo unique dans le salon en ajoutant « 2 », « 3 »… sans dépasser la longueur maximale. */
export function uniqueNickname(nickname: string, taken: Iterable<string>): string {
  const lower = new Set([...taken].map((n) => n.toLocaleLowerCase('fr')));
  if (!lower.has(nickname.toLocaleLowerCase('fr'))) return nickname;
  for (let n = 2; ; n++) {
    const suffix = String(n);
    const base = [...nickname].slice(0, NICKNAME_MAX - suffix.length).join('');
    const candidate = base + suffix;
    if (!lower.has(candidate.toLocaleLowerCase('fr'))) return candidate;
  }
}

/** Jeton de session de 128 bits, utilisé pour reprendre sa place. */
export function newSessionToken(): string {
  return randomBytes(16).toString('base64url');
}

/** Identifiant public d'un joueur, sans lien avec son jeton. */
export function newPublicId(): string {
  return randomBytes(8).toString('hex');
}
