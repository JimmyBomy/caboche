import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Avatar } from '../rooms/identity.js';
import { publicNickname } from './moderation.js';

/** Ce que la partie raconte à sa fin, joueur par joueur. */
export interface FinishedLine {
  /** Clé de classement du joueur (empreinte de son identifiant d'appareil). */
  key: string;
  nickname: string;
  avatar: Avatar;
  score: number;
  rank: number;
  correct: number;
  /** Questions auxquelles il a tenté au moins une réponse. */
  played: number;
  bestStreak: number;
}

export interface FinishedGame {
  durationMs: number;
  lines: FinishedLine[];
}

export interface PlayerStats {
  nickname: string;
  avatar: Avatar;
  games: number;
  wins: number;
  podiums: number;
  correct: number;
  played: number;
  points: number;
  playMs: number;
  bestStreak: number;
  firstAt: number;
  lastAt: number;
}

interface StatsFile {
  version: 1;
  totals: { games: number; playMs: number; correct: number };
  players: Record<string, PlayerStats>;
}

export const RANKINGS = ['victoires', 'parties', 'temps', 'bonnes', 'points'] as const;
export type Ranking = (typeof RANKINGS)[number];

const SORT: Record<Ranking, (p: PlayerStats) => number> = {
  victoires: (p) => p.wins,
  parties: (p) => p.games,
  temps: (p) => p.playMs,
  bonnes: (p) => p.correct,
  points: (p) => p.points,
};

/** Règles anti-triche : partie à plusieurs vrais appareils, et pas de partie à la chaîne. */
export const STATS_RULES = {
  minPlayers: 2,
  maxGamesPerHour: 40,
  maxPlayers: 100_000,
};

/** Empreinte publique d'un identifiant d'appareil : l'identifiant lui-même ne sort jamais du serveur. */
export function statsKey(secret: string): string {
  return createHash('sha256').update(`caboche:${secret}`).digest('hex').slice(0, 20);
}

/**
 * Statistiques de tous les joueurs, sans compte : une ligne par appareil,
 * dans un fichier JSON du dossier de données du serveur.
 */
export class StatsStore {
  private data: StatsFile = {
    version: 1,
    totals: { games: 0, playMs: 0, correct: 0 },
    players: {},
  };
  private readonly file: string;
  private writable = true;
  private readonly recent = new Map<string, number[]>();

  constructor(
    dir: string,
    private readonly now: () => number = Date.now,
  ) {
    this.file = join(dir, 'stats.json');
    try {
      mkdirSync(dir, { recursive: true });
    } catch {
      this.writable = false;
      console.warn(`Classement non enregistré sur disque : ${dir} inaccessible`);
    }
    if (existsSync(this.file)) {
      try {
        const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as StatsFile;
        if (parsed.version === 1 && parsed.players) this.data = parsed;
      } catch {
        console.warn('stats.json illisible, classement repris à zéro');
      }
    }
  }

  get playerCount(): number {
    return Object.keys(this.data.players).length;
  }

  get totals() {
    return { ...this.data.totals, players: this.playerCount };
  }

  /**
   * Enregistre une partie terminée. Ne compte que les joueurs qui ont vraiment joué,
   * une seule fois par appareil, et seulement s'il y a au moins deux appareils.
   * Renvoie les clés effectivement comptées.
   */
  record(game: FinishedGame): string[] {
    const byKey = new Map<string, FinishedLine>();
    for (const line of game.lines) {
      if (line.played === 0) continue;
      const prev = byKey.get(line.key);
      if (!prev || line.score > prev.score) byKey.set(line.key, line);
    }
    if (byKey.size < STATS_RULES.minPlayers) return [];

    const now = this.now();
    const counted: string[] = [];
    for (const [key, line] of byKey) {
      const times = (this.recent.get(key) ?? []).filter((t) => now - t < 3_600_000);
      if (times.length >= STATS_RULES.maxGamesPerHour) {
        this.recent.set(key, times);
        continue;
      }
      times.push(now);
      this.recent.set(key, times);

      let p = this.data.players[key];
      if (!p) {
        if (this.playerCount >= STATS_RULES.maxPlayers) continue;
        p = {
          nickname: line.nickname,
          avatar: line.avatar,
          games: 0,
          wins: 0,
          podiums: 0,
          correct: 0,
          played: 0,
          points: 0,
          playMs: 0,
          bestStreak: 0,
          firstAt: now,
          lastAt: now,
        };
        this.data.players[key] = p;
      }
      p.nickname = line.nickname;
      p.avatar = line.avatar;
      p.games++;
      if (line.rank === 1 && line.score > 0) p.wins++;
      if (line.rank <= 3 && line.score > 0) p.podiums++;
      p.correct += line.correct;
      p.played += line.played;
      p.points += line.score;
      p.playMs += game.durationMs;
      p.bestStreak = Math.max(p.bestStreak, line.bestStreak);
      p.lastAt = now;
      this.data.totals.correct += line.correct;
      counted.push(key);
    }
    if (counted.length) {
      this.data.totals.games++;
      this.data.totals.playMs += game.durationMs;
      if (this.recent.size > 20_000) this.recent.clear();
      this.save();
    }
    return counted;
  }

  private sorted(by: Ranking): [string, PlayerStats][] {
    const value = SORT[by];
    return Object.entries(this.data.players).sort(
      ([, a], [, b]) =>
        value(b) - value(a) || b.points - a.points || b.games - a.games || a.firstAt - b.firstAt,
    );
  }

  /** Le haut du classement, prêt à afficher (pseudos insultants masqués, aucune clé). */
  top(by: Ranking, limit = 100) {
    const value = SORT[by];
    const list = this.sorted(by).filter(([, p]) => value(p) > 0);
    let rank = 0;
    return list.slice(0, limit).map(([, p], i) => {
      const prev = list[i - 1]?.[1];
      if (!prev || value(prev) !== value(p)) rank = i + 1;
      return { rank, ...publicLine(p) };
    });
  }

  /** La ligne d'un joueur et son rang dans chaque classement. */
  me(key: string) {
    const p = this.data.players[key];
    if (!p) return null;
    const ranks = {} as Record<Ranking, number | null>;
    for (const by of RANKINGS) {
      const value = SORT[by];
      const mine = value(p);
      if (mine <= 0) {
        ranks[by] = null;
        continue;
      }
      // Rang partagé en cas d'égalité, comme dans `top`.
      let better = 0;
      for (const other of Object.values(this.data.players)) if (value(other) > mine) better++;
      ranks[by] = better + 1;
    }
    return { ...publicLine(p), ranks };
  }

  private save(): void {
    if (!this.writable) return;
    const tmp = `${this.file}.tmp`;
    try {
      writeFileSync(tmp, JSON.stringify(this.data));
      renameSync(tmp, this.file);
    } catch (error) {
      console.warn('Classement non enregistré sur disque', error);
    }
  }
}

function publicLine(p: PlayerStats) {
  return {
    nickname: publicNickname(p.nickname),
    avatar: p.avatar,
    games: p.games,
    wins: p.wins,
    podiums: p.podiums,
    correct: p.correct,
    played: p.played,
    points: p.points,
    playMs: p.playMs,
    bestStreak: p.bestStreak,
  };
}
