/**
 * Validation des réponses libres (Éclair) : normalisation, alias, refus explicites,
 * réponse exacte exigée, « Presque ! » quand on n'est pas loin. Module pur, sans état.
 */

const ARTICLES = new Set(['le', 'la', 'les', 'l', 'un', 'une', 'des', 'the', 'a', 'an']);

const NUMBER_WORDS: Record<string, string> = {
  zero: '0',
  un: '1',
  une: '1',
  deux: '2',
  trois: '3',
  quatre: '4',
  cinq: '5',
  six: '6',
  sept: '7',
  huit: '8',
  neuf: '9',
  dix: '10',
  onze: '11',
  douze: '12',
  treize: '13',
  quatorze: '14',
  quinze: '15',
  seize: '16',
  'dix sept': '17',
  'dix huit': '18',
  'dix neuf': '19',
  vingt: '20',
};

const ROMAN_PATTERN = /^(c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/;
const ROMAN_VALUES: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };

function romanToNumber(token: string): number | null {
  if (token.length < 2 || !ROMAN_PATTERN.test(token)) return null;
  let total = 0;
  for (let i = 0; i < token.length; i++) {
    const value = ROMAN_VALUES[token.charAt(i)] ?? 0;
    const next = ROMAN_VALUES[token.charAt(i + 1)] ?? 0;
    total += value < next ? -value : value;
  }
  return total;
}

/** Forme comparable d'un texte : minuscules, sans accents, sans ponctuation ni article en tête. */
export function normalize(raw: string): string {
  let s = raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .replace(/&/g, ' et ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  // Nombres en lettres (les composés d'abord), puis chiffres romains.
  s = s.replace(/\bdix (sept|huit|neuf)\b/g, (m) => NUMBER_WORDS[m] ?? m);
  let tokens = s.split(' ').filter(Boolean);
  if (tokens.length > 1 && ARTICLES.has(tokens[0] ?? '')) tokens = tokens.slice(1);
  tokens = tokens.map((tok) => {
    const word = tok !== 'un' && tok !== 'une' ? NUMBER_WORDS[tok] : undefined;
    if (word) return word;
    const roman = romanToNumber(tok);
    return roman === null ? tok : String(roman);
  });
  return tokens.join(' ');
}

/** Distance de Damerau-Levenshtein restreinte (transposition de deux lettres voisines = 1). */
export function distance(a: string, b: string): number {
  if (a === b) return 0;
  const cols = b.length + 1;
  // Tableau à plat : d[i * cols + j] = distance entre a[0..i] et b[0..j].
  const d = new Array<number>((a.length + 1) * cols).fill(0);
  const at = (i: number, j: number) => d[i * cols + j] ?? 0;
  for (let i = 0; i <= a.length; i++) d[i * cols] = i;
  for (let j = 0; j < cols; j++) d[j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, at(i - 2, j - 2) + 1);
      }
      d[i * cols + j] = v;
    }
  }
  return at(a.length, b.length);
}

/** Écart (en fautes, moins une) qui donne encore « Presque ! », selon la longueur de la réponse. */
export function tolerance(expected: string): number {
  if (/\d/.test(expected)) return 0;
  const length = expected.replace(/ /g, '').length;
  if (length < 4) return 0;
  if (length <= 7) return 1;
  return 2;
}

export interface Answerable {
  answers: string[];
  reject?: string[];
  lastNameOk?: boolean;
}

export type MatchResult = 'correct' | 'close' | 'wrong';

/** Toutes les formes acceptées, normalisées (avec le nom de famille seul si autorisé). */
export function acceptedForms(q: Answerable): string[] {
  const forms = new Set<string>();
  for (const answer of q.answers) {
    const n = normalize(answer);
    if (!n) continue;
    forms.add(n);
    if (q.lastNameOk) {
      const tokens = n.split(' ');
      if (tokens.length > 1) {
        forms.add(tokens.slice(1).join(' '));
        forms.add(tokens.at(-1) ?? n);
      }
    }
  }
  return [...forms];
}

const squash = (s: string) => s.replace(/ /g, '');

/**
 * Toutes les réponses de la banque, normalisées. Une saisie qui est elle-même la réponse
 * d'une autre question (« triathlon » pour « biathlon ») est un vrai mot, pas une faute de
 * frappe : elle ne profite jamais de la tolérance.
 */
const knownAnswers = new Set<string>();

/** Retire la marque du pluriel d'un mot : « chevaux » → « cheval », « pyramides » → « pyramide ». */
function singular(word: string): string {
  if (word.length <= 3 || /\d/.test(word)) return word;
  if (word.endsWith('aux')) return word.slice(0, -3) + 'al';
  return /[sx]$/.test(word) ? word.slice(0, -1) : word;
}

/** Retire aussi le e du féminin : « bleues » → « bleu ». */
function base(word: string): string {
  const s = singular(word);
  return s.length > 3 && s.endsWith('e') && !/\d/.test(s) ? s.slice(0, -1) : s;
}

const byWord = (f: string, fn: (w: string) => string) => f.split(' ').map(fn).join('');

/**
 * Mots qu'un s, un x ou un e changent en un autre mot. Relevés en comparant toutes les
 * réponses de la banque entre elles : à revoir quand on ajoute des réponses.
 */
const FAUX_AMIS: [string, string][] = [
  ['rein', 'reine'],
  ['amazon', 'amazone'],
  ['franc', 'france'],
  ['grec', 'grece'],
  ['mars', 'marx'],
  ['mai', 'mais'],
  ['mare', 'maree'],
  ['athene', 'athenes'],
  ['renne', 'rennes'],
];

/**
 * Même mot au pluriel ou à un autre accord près (« pyramides » = « pyramide »,
 * « bleue » = « bleu », « chevaux » = « cheval »), sauf faux amis (« reine » ≠ « rein »).
 */
export function sameWord(guess: string, answer: string): boolean {
  const [a, b] = [guess, answer];
  const [sa, sb] = [byWord(a, singular), byWord(b, singular)];
  // Le e du féminin peut être ajouté, pas oublié : « zidan » n'est pas « zidane ».
  if (sa !== sb && (sa.length < sb.length || byWord(a, base) !== byWord(b, base))) return false;
  for (const [x, y] of FAUX_AMIS) {
    if ((squash(a) === x && squash(b) === y) || (squash(a) === y && squash(b) === x)) return false;
    if (sa !== sb && ((sa === x && sb === y) || (sa === y && sb === x))) return false;
  }
  return true;
}

export function rememberAnswers(questions: Iterable<Answerable>): void {
  for (const q of questions) {
    for (const form of acceptedForms(q)) knownAnswers.add(squash(form));
  }
}

export function matchAnswer(guess: string, q: Answerable): MatchResult {
  const g = normalize(guess);
  if (!g) return 'wrong';
  const forms = acceptedForms(q);
  if (forms.includes(g) || forms.some((f) => squash(f) === squash(g))) return 'correct';

  const rejects = (q.reject ?? []).map(normalize).filter(Boolean);
  if (rejects.some((r) => squash(r) === squash(g))) return 'wrong';
  if (rejects.some((r) => sameWord(g, r))) return 'wrong';
  // Pluriels et accords ne sont pas des fautes (choix de JIMMY).
  if (forms.some((f) => sameWord(g, f))) return 'correct';
  if (knownAnswers.has(squash(g))) return 'wrong';

  // Réponse exacte exigée (choix de JIMMY) : une faute de frappe n'est jamais acceptée.
  // Elle donne seulement « Presque ! », qui compte comme un essai raté.
  let close = false;
  for (const form of forms) {
    if (/\d/.test(form) || /\d/.test(g)) continue;
    if (distance(squash(g), squash(form)) <= tolerance(form) + 1) close = true;
  }
  return close ? 'close' : 'wrong';
}

/**
 * Le texte donne-t-il la réponse ? Vrai si un groupe de mots du texte serait accepté comme
 * bonne réponse, ou en serait tout proche. Sert à bloquer un message du chat pendant une question.
 */
export function mentionsAnswer(text: string, q: Answerable): boolean {
  const tokens = normalize(text).split(' ').filter(Boolean);
  if (tokens.length === 0) return false;
  const longest = Math.max(1, ...acceptedForms(q).map((f) => f.split(' ').length));
  for (let size = 1; size <= Math.min(tokens.length, longest + 1); size++) {
    for (let i = 0; i + size <= tokens.length; i++) {
      // « Presque ! » compte aussi : « c'est pari » donne la réponse aux autres.
      if (matchAnswer(tokens.slice(i, i + size).join(' '), q) !== 'wrong') return true;
    }
  }
  return false;
}

/**
 * Une réponse fausse peut-elle être montrée aux autres joueurs pendant la question ?
 * Non si elle contient la réponse (« Paris Texas » pour « Paris ») ou si elle en est trop
 * proche (« Presque ! » et un peu au delà) : les autres n'auraient qu'à la corriger.
 */
export function safeToShow(guess: string, q: Answerable): boolean {
  if (mentionsAnswer(guess, q)) return false;
  const g = squash(normalize(guess));
  if (!g) return true;
  return acceptedForms(q).every((form) => {
    const f = squash(form);
    const limit = f.length < 4 ? 1 : Math.max(tolerance(form) + 2, Math.floor(f.length * 0.4));
    return distance(g, f) > limit;
  });
}

/**
 * La réponse montrée à la révélation. Quand l'énoncé demande « Donne l'un des… », toutes les
 * bonnes réponses sont montrées (« Canada ou Mexique »), sans les simples variantes :
 * « Jobs » disparaît derrière « Steve Jobs ».
 */
export function revealedAnswer(q: { prompt: string; answers: string[] }): string {
  const first = q.answers[0] ?? '';
  if (!/donne l['’]une? /i.test(q.prompt)) return first;
  const forms = q.answers.map((answer) => ({ answer, words: normalize(answer).split(' ') }));
  const kept: string[] = [];
  const seen = new Set<string>();
  for (const f of forms) {
    const key = f.words.join(' ');
    if (!key || seen.has(key)) continue;
    const variant = forms.some(
      (o) => o.words.length > f.words.length && f.words.every((w) => o.words.includes(w)),
    );
    if (variant) continue;
    seen.add(key);
    kept.push(f.answer);
  }
  if (kept.length < 2) return first;
  return `${kept.slice(0, -1).join(', ')} ou ${kept.at(-1)}`;
}
