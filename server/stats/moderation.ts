/**
 * Pseudos affichés publiquement (tables ouvertes, classement).
 * Les pseudos sont déjà limités aux lettres, chiffres, `_` et `-` ; ici on masque seulement
 * les insultes évidentes, mot par mot ou collées dans le pseudo.
 */
/** Refusés même collés dans le pseudo (« xXconnardXx »). */
const GLUED = [
  'connard',
  'connasse',
  'conasse',
  'encule',
  'salope',
  'salaud',
  'putain',
  'batard',
  'couille',
  'niquer',
  'negre',
  'negro',
  'nigga',
  'nigger',
  'bougnoule',
  'youpin',
  'nazi',
  'hitler',
  'pedophile',
  'violeur',
  'fuck',
  'bitch',
  'whore',
  'porno',
  'merde',
];

/** Mots courts refusés seulement entiers, pour ne pas masquer « Computer » ou « Dickens ». */
const WHOLE = new Set([
  'pute',
  'pd',
  'fdp',
  'ntm',
  'bite',
  'zizi',
  'nique',
  'chatte',
  'tapette',
  'pedo',
  'viol',
  'sexe',
  'dick',
  'cunt',
  'shit',
  'porn',
]);

function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's');
}

export function isOffensive(nickname: string): boolean {
  const folded = fold(nickname);
  const words = folded.split(/[\s_-]+/).filter(Boolean);
  const glued = words.join('');
  return words.some((w) => WHOLE.has(w)) || GLUED.some((bad) => glued.includes(bad));
}

export const HIDDEN_NICKNAME = 'Pseudo masqué';

export function publicNickname(nickname: string): string {
  return isOffensive(nickname) ? HIDDEN_NICKNAME : nickname;
}

/** Jurons du quotidien tolérés dans le chat entre potes : seules les insultes sont masquées. */
const CHAT_TOLERATED = new Set(['merde', 'putain']);

/**
 * Masque les insultes d'un message (chat ou réponse affichée aux autres) mot par mot :
 * « t'es un connard » devient « t'es un ••••••• ». Le reste du texte est gardé tel quel.
 */
export function censor(text: string): string {
  return text.replace(/[\p{L}\p{N}]+/gu, (word) => {
    const folded = fold(word);
    if (WHOLE.has(folded)) return '•'.repeat(word.length);
    const hit = GLUED.some((bad) => !CHAT_TOLERATED.has(bad) && folded.includes(bad));
    return hit ? '•'.repeat(word.length) : word;
  });
}
