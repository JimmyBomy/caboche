import type { Scheduler } from '../rooms/RoomManager.js';
import type { Avatar } from '../rooms/identity.js';
import { HORS_TIRAGE_GENERAL, type EclairQuestion, type Theme } from '../questions/schema.js';
import { censor } from '../stats/moderation.js';
import { matchAnswer, revealedAnswer, safeToShow, type MatchResult } from './matcher.js';
import { seededRandom, shuffle } from './rng.js';
import type { GameSettings } from './settings.js';

export const TIMINGS = {
  countdownMs: 3_000,
  revealMs: 5_000,
  maxTries: 5,
  minTryGapMs: 400,
};

export type Phase = 'countdown' | 'question' | 'reveal' | 'podium';

/** Ce que le jeu a besoin de savoir des joueurs, sans dépendre du salon ni du réseau. */
export interface Roster {
  /** Joueurs actuellement présents et connectés. */
  connectedIds(): string[];
  profile(id: string): { nickname: string; avatar: Avatar } | undefined;
}

interface ScoreLine {
  id: string;
  nickname: string;
  avatar: Avatar;
  score: number;
  correct: number;
  streak: number;
  bestStreak: number;
  wrongTries: number;
  /** Questions où le joueur a tenté au moins une réponse. */
  played: number;
  fastestMs: number | null;
  totalTimeMs: number;
  byTheme: Partial<Record<Theme, number>>;
}

/** Dernier essai d'un joueur sur la question en cours, tel que les autres le voient. */
interface Attempt {
  text: string;
  verdict: MatchResult;
  /** Le texte peut-il être montré avant la révélation (faux et loin de la réponse) ? */
  shown: boolean;
  at: number;
}

/** Longueur maximale d'une réponse affichée aux autres. */
const SHOWN_MAX = 40;

interface Find {
  id: string;
  rank: number;
  ms: number;
  gain: number;
}

export type AnswerResult =
  | { ok: true; result: 'correct'; rank: number; gain: number }
  | { ok: true; result: 'wrong' | 'close'; triesLeft: number }
  | { ok: false; error: 'not_now' | 'already_found' | 'no_tries_left' | 'too_fast' };

export interface GameOptions {
  questions: EclairQuestion[];
  settings: GameSettings;
  roster: Roster;
  scheduler: Scheduler;
  seed: number;
  onChange: () => void;
  /** Appelé une fois, quand la partie arrive au podium. */
  onFinish?: (summary: GameSummary) => void;
}

export interface GameSummary {
  durationMs: number;
  lines: {
    id: string;
    nickname: string;
    avatar: Avatar;
    score: number;
    rank: number;
    correct: number;
    played: number;
    bestStreak: number;
  }[];
}

export function pointsFor(rank: number, remainingMs: number, totalMs: number): number {
  const base = rank === 1 ? 100 : rank === 2 ? 80 : rank === 3 ? 65 : 50;
  const speed = Math.round((30 * Math.max(0, remainingMs)) / totalMs);
  return base + speed;
}

/**
 * Une partie Éclair : machine à états pilotée par des minuteurs serveur.
 * Ne connaît ni Socket.IO ni le salon, seulement un `Roster` et une fonction `onChange`.
 */
export class Game {
  phase: Phase = 'countdown';
  endsAt: number | null = null;
  index = -1;
  readonly questions: EclairQuestion[];
  readonly settings: GameSettings;
  private readonly scores = new Map<string, ScoreLine>();
  private finds: Find[] = [];
  private tries = new Map<string, { count: number; last: number }>();
  private attempts = new Map<string, Attempt>();
  private questionStartedAt = 0;
  private firstBloodTaken = false;
  private timer: unknown = null;
  private stopped = false;
  private readonly roster: Roster;
  private readonly scheduler: Scheduler;
  private readonly onChange: () => void;
  private readonly onFinish: (summary: GameSummary) => void;
  private startedAt = 0;

  constructor(options: GameOptions) {
    this.questions = options.questions;
    this.settings = options.settings;
    this.roster = options.roster;
    this.scheduler = options.scheduler;
    this.onChange = options.onChange;
    this.onFinish = options.onFinish ?? (() => undefined);
    void options.seed;
    for (const id of this.roster.connectedIds()) this.ensurePlayer(id);
  }

  get durationMs(): number {
    return this.settings.timeSec * 1000;
  }

  get current(): EclairQuestion | undefined {
    return this.questions[this.index];
  }

  start(): void {
    this.startedAt = this.scheduler.now();
    this.setPhase('countdown', TIMINGS.countdownMs, () => this.nextQuestion());
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) this.scheduler.clearTimeout(this.timer);
    this.timer = null;
  }

  /** Ajoute un joueur arrivé en cours de partie (0 point). */
  ensurePlayer(id: string): void {
    if (this.scores.has(id)) return;
    const profile = this.roster.profile(id);
    if (!profile) return;
    this.scores.set(id, {
      id,
      nickname: profile.nickname,
      avatar: profile.avatar,
      score: 0,
      correct: 0,
      streak: 0,
      bestStreak: 0,
      wrongTries: 0,
      played: 0,
      fastestMs: null,
      totalTimeMs: 0,
      byTheme: {},
    });
  }

  answer(playerId: string, text: string): AnswerResult {
    const q = this.current;
    if (this.phase !== 'question' || !q) return { ok: false, error: 'not_now' };
    this.ensurePlayer(playerId);
    if (this.finds.some((f) => f.id === playerId)) return { ok: false, error: 'already_found' };
    const now = this.scheduler.now();
    const tries = this.tries.get(playerId) ?? { count: 0, last: -Infinity };
    if (tries.count >= TIMINGS.maxTries) return { ok: false, error: 'no_tries_left' };
    if (now - tries.last < TIMINGS.minTryGapMs) return { ok: false, error: 'too_fast' };
    const line = this.scores.get(playerId);
    if (!line) return { ok: false, error: 'not_now' };
    if (tries.count === 0) line.played++;
    tries.count++;
    tries.last = now;
    this.tries.set(playerId, tries);

    const result = matchAnswer(text, q);
    const shownText = censor(text.trim().replace(/\s+/g, ' ')).slice(0, SHOWN_MAX);
    this.attempts.delete(playerId);
    this.attempts.set(playerId, {
      text: shownText,
      verdict: result,
      shown: result === 'wrong' && safeToShow(text, q),
      at: now,
    });
    if (result !== 'correct') {
      line.wrongTries++;
      this.onChange();
      return { ok: true, result, triesLeft: TIMINGS.maxTries - tries.count };
    }

    const rank = this.finds.length + 1;
    const ms = now - this.questionStartedAt;
    let gain = pointsFor(rank, (this.endsAt ?? now) - now, this.durationMs);
    if (!this.firstBloodTaken) {
      this.firstBloodTaken = true;
      gain += 10;
    }
    this.finds.push({ id: playerId, rank, ms, gain });
    line.score += gain;
    line.correct++;
    line.streak++;
    line.bestStreak = Math.max(line.bestStreak, line.streak);
    line.totalTimeMs += ms;
    line.fastestMs = line.fastestMs === null ? ms : Math.min(line.fastestMs, ms);
    line.byTheme[q.theme] = (line.byTheme[q.theme] ?? 0) + 1;

    const waiting = this.roster.connectedIds().filter((id) => !this.finds.some((f) => f.id === id));
    if (waiting.length === 0) this.reveal();
    else this.onChange();
    return { ok: true, result: 'correct', rank, gain };
  }

  /** Un joueur parti peut débloquer la question si tous les autres ont trouvé. */
  rosterChanged(): void {
    if (this.phase !== 'question') return;
    const connected = this.roster.connectedIds();
    if (connected.length > 0 && connected.every((id) => this.finds.some((f) => f.id === id))) {
      this.reveal();
    }
  }

  private nextQuestion(): void {
    this.index++;
    if (this.index >= this.questions.length) return this.podium();
    this.finds = [];
    this.tries = new Map();
    this.attempts = new Map();
    this.questionStartedAt = this.scheduler.now();
    this.setPhase('question', this.durationMs, () => this.reveal());
  }

  private reveal(): void {
    for (const line of this.scores.values()) {
      if (!this.finds.some((f) => f.id === line.id)) line.streak = 0;
    }
    // Les questions s'enchaînent sans pause : le classement reste visible à côté de la carte.
    this.setPhase('reveal', TIMINGS.revealMs, () => this.nextQuestion());
  }

  private podium(): void {
    this.setPhase('podium', null, null);
    if (this.stopped) return;
    const ranks = new Map(this.leaderboard().map((l) => [l.id, l.rank]));
    this.onFinish({
      durationMs: this.scheduler.now() - this.startedAt,
      lines: [...this.scores.values()].map((l) => ({
        id: l.id,
        nickname: l.nickname,
        avatar: l.avatar,
        score: l.score,
        rank: ranks.get(l.id) ?? 0,
        correct: l.correct,
        played: l.played,
        bestStreak: l.bestStreak,
      })),
    });
  }

  private setPhase(phase: Phase, ms: number | null, then: (() => void) | null): void {
    if (this.stopped) return;
    if (this.timer !== null) this.scheduler.clearTimeout(this.timer);
    this.timer = null;
    this.phase = phase;
    this.endsAt = ms === null ? null : this.scheduler.now() + ms;
    if (ms !== null && then) {
      this.timer = this.scheduler.setTimeout(() => {
        this.timer = null;
        then();
      }, ms);
    }
    this.onChange();
  }

  /** Classement : points, puis somme des temps de réponse la plus faible, puis ex aequo. */
  leaderboard() {
    const connected = new Set(this.roster.connectedIds());
    const lines = [...this.scores.values()].sort(
      (a, b) => b.score - a.score || a.totalTimeMs - b.totalTimeMs,
    );
    let rank = 0;
    return lines.map((l, i) => {
      const prev = lines[i - 1];
      if (!prev || prev.score !== l.score || prev.totalTimeMs !== l.totalTimeMs) rank = i + 1;
      return {
        id: l.id,
        nickname: l.nickname,
        avatar: l.avatar,
        score: l.score,
        rank,
        connected: connected.has(l.id),
      };
    });
  }

  private stats() {
    const lines = [...this.scores.values()];
    const pick = (score: (l: ScoreLine) => number | null, lowest = false) => {
      let best: ScoreLine | null = null;
      let bestValue = 0;
      for (const l of lines) {
        const v = score(l);
        if (v === null || v <= 0) continue;
        if (!best || (lowest ? v < bestValue : v > bestValue)) {
          best = l;
          bestValue = v;
        }
      }
      return best ? { id: best.id, nickname: best.nickname, value: bestValue } : null;
    };
    let themeBest: { id: string; nickname: string; value: number; theme: Theme } | null = null;
    for (const l of lines) {
      for (const [theme, n] of Object.entries(l.byTheme) as [Theme, number][]) {
        if (!themeBest || n > themeBest.value) {
          themeBest = { id: l.id, nickname: l.nickname, value: n, theme };
        }
      }
    }
    return {
      fastest: pick((l) => l.fastestMs, true),
      streak: pick((l) => l.bestStreak),
      stubborn: pick((l) => l.wrongTries),
      theme: themeBest,
    };
  }

  /** Ce que tout le monde voit. Pendant la question, aucune réponse ni alias. */
  publicState() {
    const q = this.current;
    const showAnswer = this.phase === 'reveal';
    return {
      phase: this.phase,
      endsAt: this.endsAt,
      now: this.scheduler.now(),
      round: Math.max(0, this.index + 1),
      rounds: this.questions.length,
      durationMs: this.durationMs,
      settings: this.settings,
      question:
        q && (this.phase === 'question' || this.phase === 'reveal')
          ? {
              id: q.id,
              prompt: q.prompt,
              theme: q.theme,
              difficulty: q.difficulty,
              image: q.image ? { url: `/img/q/${q.image.file}`, alt: q.image.alt } : null,
            }
          : null,
      found: this.phase === 'question' ? this.finds.map((f) => ({ id: f.id, rank: f.rank })) : [],
      reveal:
        showAnswer && q
          ? {
              answer: revealedAnswer(q),
              fact: q.fact ?? null,
              credit: q.image ? `${q.image.credit}, ${q.image.license}` : null,
              results: this.finds.map((f) => ({ ...f })),
            }
          : null,
      guesses: this.guesses(),
      leaderboard: this.leaderboard(),
      stats: this.phase === 'podium' ? this.stats() : null,
    };
  }

  /**
   * Le dernier essai de chaque joueur, du plus ancien au plus récent.
   * Pendant la question, seules les réponses fausses et éloignées de la bonne sont lisibles :
   * une bonne réponse ou un « Presque ! » n'affiche que son verdict. À la révélation, tout se lit.
   */
  private guesses() {
    if (this.phase !== 'question' && this.phase !== 'reveal') return [];
    const open = this.phase === 'reveal';
    return [...this.attempts].map(([id, a]) => ({
      id,
      text: open || a.shown ? a.text : null,
      verdict: a.verdict,
      tries: this.tries.get(id)?.count ?? 0,
      at: a.at,
    }));
  }

  /** Ce que seul ce joueur voit (pour reprendre après une reconnexion). */
  privateState(playerId: string) {
    const tries = this.tries.get(playerId)?.count ?? 0;
    return {
      found: this.phase === 'question' && this.finds.some((f) => f.id === playerId),
      triesLeft: TIMINGS.maxTries - tries,
    };
  }
}

export type PublicGameState = ReturnType<Game['publicState']>;

/**
 * Tire les questions d'une partie. Les questions jamais vues passent avant tout le reste,
 * puis celles du bon niveau ; à l'intérieur d'un même palier, les thèmes alternent.
 * `seen` compte combien de fois chaque question a déjà été vue (salon et joueurs présents).
 */
/** Thèmes trop pointus pour revenir à chaque partie (voir drawQuestions). */
export const RARE_THEMES: ReadonlySet<Theme> = new Set<Theme>(['ardennes']);

export function drawQuestions(
  bank: EclairQuestion[],
  settings: GameSettings,
  seen: ReadonlyMap<string, number>,
  seed: number,
): EclairQuestion[] {
  const random = seededRandom(seed);
  const themes = new Set(
    settings.themes.length
      ? settings.themes
      : bank.map((q) => q.theme).filter((th) => !HORS_TIRAGE_GENERAL.has(th)),
  );
  const inThemes = bank.filter((q) => themes.has(q.theme));
  const level = settings.difficulty === 'melange' ? null : DIFFICULTY_LEVEL[settings.difficulty];
  // Le niveau compte moins que la variété : à vue égale, une question d'un autre niveau
  // passe avant un deuxième tour du même thème.
  const tierOf = (q: EclairQuestion) => seen.get(q.id) ?? 0;
  const offLevel = (q: EclairQuestion) => (level === null || q.difficulty === level ? 0 : 1);

  const tiers = new Map<number, EclairQuestion[]>();
  for (const q of shuffle(inThemes, random)) {
    const t = tierOf(q);
    const list = tiers.get(t) ?? [];
    list.push(q);
    tiers.set(t, list);
  }

  // Thèmes locaux (une poignée de questions sur un coin précis) : ils pèsent plus lourd dans
  // le décompte, donc sortent dans environ une partie sur trois, une fois au plus quand
  // d'autres thèmes sont jouables. Seuls dans la sélection, ils restent tirés normalement.
  const rareStart = new Map<Theme, number>();
  for (const th of RARE_THEMES) rareStart.set(th, random() < 1 / 3 ? 0 : 1);
  const cost = (th: Theme) => (RARE_THEMES.has(th) ? 2 : 1);

  const out: EclairQuestion[] = [];
  for (const t of [...tiers.keys()].sort((a, b) => a - b)) {
    if (out.length >= settings.rounds) break;
    const byTheme = new Map<Theme, EclairQuestion[]>();
    for (const q of tiers.get(t) ?? []) {
      const list = byTheme.get(q.theme) ?? [];
      list.push(q);
      byTheme.set(q.theme, list);
    }
    // Le bon niveau en fin de liste, pour sortir en premier avec pop().
    for (const list of byTheme.values()) list.sort((a, b) => offLevel(b) - offLevel(a));
    // On sert toujours un des thèmes les moins présents dans la partie : les thèmes
    // se répartissent au mieux, même d'un palier à l'autre.
    const count = new Map<Theme, number>(rareStart);
    for (const q of out) count.set(q.theme, (count.get(q.theme) ?? 0) + cost(q.theme));
    while (out.length < settings.rounds) {
      const open = shuffle(
        [...byTheme.values()].filter((list) => list.length > 0),
        random,
      );
      const fewest = Math.min(...open.map((list) => count.get(list[0]?.theme as Theme) ?? 0));
      const rank = (list: EclairQuestion[]) => {
        const q = list.at(-1);
        return !q || (count.get(q.theme) ?? 0) > fewest ? 9 : offLevel(q);
      };
      const q = open.sort((a, b) => rank(a) - rank(b))[0]?.pop();
      if (!q) break;
      out.push(q);
      count.set(q.theme, (count.get(q.theme) ?? 0) + cost(q.theme));
    }
  }
  // Si un thème prend plus de la moitié de la partie, il se suivrait forcément : on
  // échange ses dernières questions contre celles d'autres thèmes, même déjà vues.
  const chosen = new Set(out);
  const spare = shuffle(
    inThemes.filter((q) => !chosen.has(q)),
    random,
  ).sort((a, b) => tierOf(a) * 2 + offLevel(a) - (tierOf(b) * 2 + offLevel(b)));
  for (;;) {
    const count = new Map<Theme, number>();
    for (const q of out) count.set(q.theme, (count.get(q.theme) ?? 0) + 1);
    const [heavy, most] = [...count.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    if (!heavy || most <= Math.ceil(out.length / 2)) break;
    const i = spare.findIndex((q) => q.theme !== heavy);
    const swap = spare.splice(i, 1)[0];
    if (i < 0 || !swap) break;
    out[out.map((q) => q.theme).lastIndexOf(heavy)] = swap;
  }
  return spreadThemes(out);
}

/**
 * Remet les questions dans un ordre où deux questions de suite n'ont jamais le même thème,
 * quand c'est possible. L'ordre du tirage est gardé au mieux (les questions neuves d'abord) :
 * on prend la première question qui ne suit pas son propre thème et ne bloque pas la suite.
 */
export function spreadThemes<T extends { theme: string }>(items: T[]): T[] {
  const left = [...items];
  const out: T[] = [];
  const counts = () => {
    const c = new Map<string, number>();
    for (const q of left) c.set(q.theme, (c.get(q.theme) ?? 0) + 1);
    return c;
  };
  // Après avoir posé `placed`, reste-t-il un ordre possible pour `left` ?
  const stillPossible = (placed: string) => {
    const r = left.length;
    for (const [th, n] of counts()) {
      if (n > (th === placed ? Math.floor(r / 2) : Math.ceil(r / 2))) return false;
    }
    return true;
  };
  while (left.length) {
    const previous = out.at(-1)?.theme;
    let pick = -1;
    for (let i = 0; i < left.length && pick < 0; i++) {
      const q = left[i];
      if (!q || q.theme === previous) continue;
      left.splice(i, 1);
      if (stillPossible(q.theme)) pick = i;
      left.splice(i, 0, q);
    }
    if (pick < 0) {
      // Impossible d'éviter la répétition : on prend le thème le plus chargé.
      const c = counts();
      const most = Math.max(...c.values());
      pick = left.findIndex((q) => q.theme !== previous && c.get(q.theme) === most);
      if (pick < 0) pick = 0;
    }
    const [q] = left.splice(pick, 1);
    if (q) out.push(q);
  }
  return out;
}

const DIFFICULTY_LEVEL = { facile: 1, normal: 2, corse: 3 } as const;
