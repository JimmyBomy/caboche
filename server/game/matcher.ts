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
  s = s.replace(/\bdix (sept|huit|neuv)ieme\b/g, (_m, u: string) => `${DIX[u] ?? ''}e`);
  s = s.replace(/\bdix (sept|huit|neuf)\b/g, (m) => NUMBER_WORDS[m] ?? m);
  let tokens = s.split(' ').filter(Boolean);
  if (tokens.length > 1 && ARTICLES.has(tokens[0] ?? '')) tokens = tokens.slice(1);
  const several = tokens.length > 1;
  tokens = tokens.map((tok, i) => {
    const word = tok !== 'un' && tok !== 'une' ? NUMBER_WORDS[tok] : undefined;
    if (word) return word;
    const abbr = ABBREVIATIONS[tok];
    if (abbr && several) return abbr;
    // Ordinaux, seulement dans un nom de plusieurs mots : « François Ier », « François
    // premier » et « François 1er » s'écrivent tous « francois 1 ».
    const ordinal = several ? ordinalToNumber(tok) : null;
    if (ordinal !== null) return String(ordinal);
    // Une lettre seule après un nom : « Charles V », « Henri I », « Elder Scrolls V ».
    if (several && i > 0 && /^[ivx]$/.test(tok)) {
      return String(ROMAN_VALUES[tok]);
    }
    const roman = romanToNumber(tok);
    return roman === null ? tok : String(roman);
  });
  return tokens.join(' ');
}

const DIX: Record<string, string> = { sept: '17', huit: '18', neuv: '19' };

const ABBREVIATIONS: Record<string, string> = { st: 'saint', ste: 'sainte', mt: 'mont' };

const ORDINAL_WORDS: Record<string, number> = {
  premier: 1,
  premiere: 1,
  second: 2,
  seconde: 2,
  deuxieme: 2,
  troisieme: 3,
  quatrieme: 4,
  cinquieme: 5,
  sixieme: 6,
  septieme: 7,
  huitieme: 8,
  neuvieme: 9,
  dixieme: 10,
  onzieme: 11,
  douzieme: 12,
  treizieme: 13,
  quatorzieme: 14,
  quinzieme: 15,
  seizieme: 16,
  vingtieme: 20,
};

/** « 1er », « 2e », « 3ème », « Ier », « IIe », « XIVe », « premier », « second »… */
function ordinalToNumber(tok: string): number | null {
  const word = ORDINAL_WORDS[tok];
  if (word !== undefined) return word;
  const digits = /^(\d+)(er|ere|re|e|eme|nd|nde)$/.exec(tok);
  if (digits) return Number(digits[1]);
  const roman = /^([ivxlc]+)(er|ere|re|e|eme)$/.exec(tok);
  if (!roman?.[1]) return null;
  if (roman[1].length === 1) return ROMAN_VALUES[roman[1]] ?? null;
  return romanToNumber(roman[1]);
}

/** Minuscules, sans accents ni ponctuation, sans toucher aux nombres. */
function plain(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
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

/** Fautes permises dans un nom de personne : aucune sous 4 lettres, 2 au-delà de 10. */
export function nameTolerance(expected: string): number {
  const length = squash(expected).length;
  if (length < 4) return 0;
  return length > 10 ? 2 : 1;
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
  person?: boolean;
  /** L'énoncé : un mot générique qu'il contient déjà (« musée ») devient facultatif. */
  prompt?: string;
}

/**
 * Mots génériques d'un nom de lieu ou d'objet. Si la question le dit déjà (« le musée
 * consacré au poète »), la partie distinctive suffit : « Arthur Rimbaud » pour
 * « Musée Arthur Rimbaud ».
 */
const GENERIC = new Set(
  (
    'musee chateau tour lac mont mont massif ile iles cathedrale basilique eglise abbaye place rue ' +
    'avenue boulevard pont fleuve riviere mer ocean golfe baie cap desert foret parc jardin palais ' +
    'stade gare port porte arc colonne statue chaine volcan canal detroit col pic plateau vallee ' +
    'grotte gorges chutes cascade plage quartier ville village region departement province etat ' +
    'royaume empire republique ecole universite lycee hopital festival salon prix trophee coupe ' +
    'championnat tournoi grand prix film serie saga jeu groupe club equipe marque magasin ' +
    'restaurant journal magazine emission langue dialecte alphabet planete etoile constellation ' +
    'galaxie satellite mission fusee navire bateau train avion operation bataille guerre traite ' +
    'loi edit tendon muscle nerf glande fromage vin plat sauce dessert gateau biscuit boisson biere cocktail'
  ).split(' '),
);

const PLACE_WORDS = new Set(['monument', 'monuments', 'batiment', 'edifice', 'lieu', 'site']);
const MONUMENT_TYPES = new Set(
  'musee chateau tour cathedrale basilique eglise abbaye place pont palais arc colonne statue porte gare stade'.split(
    ' ',
  ),
);

/** « musée arthur rimbaud » → « arthur rimbaud » si l'énoncé parle déjà d'un musée. */
function withoutGeneric(form: string, prompt: string): string | null {
  const tokens = form.split(' ');
  const head = tokens[0] ?? '';
  if (tokens.length < 2 || !GENERIC.has(head)) return null;
  const words = prompt.split(' ');
  const said = words.some((w) => w === head || singularWord(w) === head);
  // « Quel est ce monument ? » sur une photo : le type se voit, le lieu suffit.
  const photoOfPlace = words.some((w) => PLACE_WORDS.has(w)) && MONUMENT_TYPES.has(head);
  if (!said && !photoOfPlace) return null;
  let rest = tokens.slice(1);
  if (['de', 'du', 'des', 'd', 'la', 'le', 'l'].includes(rest[0] ?? '')) rest = rest.slice(1);
  if (['la', 'le', 'l', 'les'].includes(rest[0] ?? '')) rest = rest.slice(1);
  const out = rest.join(' ');
  return out.replace(/ /g, '').length >= 3 ? out : null;
}

export type MatchResult = 'correct' | 'close' | 'wrong';

/** Toutes les formes acceptées, normalisées (avec le nom de famille seul si autorisé). */
export function acceptedForms(q: Answerable): string[] {
  const forms = new Set<string>();
  for (const answer of q.answers) {
    const n = normalize(answer);
    if (!n) continue;
    forms.add(n);
    const bare = q.prompt ? withoutGeneric(n, normalize(q.prompt)) : null;
    if (bare) forms.add(bare);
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

/** Sans espaces, sauf entre deux nombres : « 1 2 » (un demi) n'est pas « 12 ». */
const squash = (s: string) => s.replace(/(?<!\d) | (?!\d)/g, '');

/**
 * Toutes les réponses de la banque, normalisées. Une saisie qui est elle-même la réponse
 * d'une autre question (« triathlon » pour « biathlon ») est un vrai mot, pas une faute de
 * frappe : elle ne profite jamais de la tolérance.
 */
const knownAnswers = new Set<string>();

const singularWord = (w: string) => singular(w);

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

const byWord = (f: string, fn: (w: string) => string) => squash(f.split(' ').map(fn).join(' '));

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
  // « d'achille » pour « Tendon d'Achille » : le joueur a gardé la liaison du nom complet.
  const linked = normalize(g.match(/^(?:de|du|des|d) (.+)$/)?.[1] ?? '');
  if (linked && forms.some((f) => squash(f) === squash(linked))) return 'correct';
  // « labeille » tapé sans apostrophe pour « l'abeille ».
  const unglued = g.replace(/^l(?=[aeiouyh]\S{3})/, '');
  if (unglued !== g && forms.some((f) => squash(f) === squash(unglued))) return 'correct';
  // Mots collés sans conversion des nombres : « pontneuf » pour « Pont-Neuf ».
  if (q.answers.some((a) => squash(plain(a)) === squash(plain(guess)))) return 'correct';

  const rejects = (q.reject ?? []).map(normalize).filter(Boolean);
  if (rejects.some((r) => squash(r) === squash(g))) return 'wrong';
  if (rejects.some((r) => sameWord(g, r))) return 'wrong';
  // Pluriels et accords ne sont pas des fautes (choix de JIMMY).
  if (forms.some((f) => sameWord(g, f))) return 'correct';
  if (knownAnswers.has(squash(g))) return 'wrong';

  // Réponse exacte exigée (choix de JIMMY), sauf pour les noms de personnes : une petite
  // faute passe (« carlson » pour Carlsen), à condition de garder la première lettre.
  // Ailleurs, une faute donne seulement « Presque ! », qui compte comme un essai raté.
  let best = Infinity;
  let close = false;
  for (const form of forms) {
    if (/\d/.test(form) || /\d/.test(g)) continue;
    const d = distance(byWord(g, singular), byWord(form, singular));
    const sameStart = g.charAt(0) === form.charAt(0);
    if ((q.person || q.lastNameOk) && sameStart && d <= nameTolerance(form))
      best = Math.min(best, d);
    else if (distance(squash(g), squash(form)) <= tolerance(form) + 1) close = true;
  }
  if (best !== Infinity) {
    // Une saisie plus proche d'un refus explicite que de la bonne réponse reste fausse.
    const nearestReject = Math.min(...rejects.map((r) => distance(squash(g), squash(r))));
    if (nearestReject > best) return 'correct';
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
