import { randomInt } from 'node:crypto';

/** Alphabet sans I, O ni L pour éviter les confusions à l'oral et à l'écrit. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LENGTH = 4;
export const CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/;

/** Codes refusés tels quels. */
const BLOCKED_CODES = new Set([
  'FUCK',
  'SHIT',
  'CUNT',
  'DICK',
  'COCK',
  'TWAT',
  'CRAP',
  'PUTE',
  'CACA',
  'SUCE',
  'ANUS',
  'SEXE',
  'SEXY',
  'NAZI',
  'CUCK',
  'PUSY',
  'MERD',
  'NUDE',
  'RAPE',
  'PEDE',
  'GAYS',
  'JUIF',
  'NEGR',
  'BRAN',
  'ZGEG',
  'BYTE',
  'TEUB',
  'KEUF',
  'PUTA',
  'NAZE',
]);

/** Fragments interdits n'importe où dans le code. */
const BLOCKED_FRAGMENTS = [
  'FDP',
  'NTM',
  'SEX',
  'ASS',
  'KKK',
  'WTF',
  'PD',
  'TG',
  'FCK',
  'CUL',
  'ZB',
];

export function isBlockedCode(code: string): boolean {
  if (BLOCKED_CODES.has(code)) return true;
  return BLOCKED_FRAGMENTS.some((fragment) => code.includes(fragment));
}

export type RandomInt = (maxExclusive: number) => number;

export function randomCode(rand: RandomInt = randomInt): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return code;
}

/**
 * Tire un code libre et propre. Avec 23^4 ≈ 280 000 combinaisons, la boucle
 * finit vite ; la limite protège contre un générateur défaillant.
 */
export function generateCode(
  isTaken: (code: string) => boolean,
  rand: RandomInt = randomInt,
): string {
  for (let attempt = 0; attempt < 10_000; attempt++) {
    const code = randomCode(rand);
    if (!isBlockedCode(code) && !isTaken(code)) return code;
  }
  throw new Error('Impossible de générer un code de salon libre');
}
