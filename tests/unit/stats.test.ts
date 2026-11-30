import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { censor, isOffensive, publicNickname } from '../../server/stats/moderation.js';
import { STATS_RULES, StatsStore, statsKey, type FinishedLine } from '../../server/stats/store.js';

const avatar = { shape: 'rond', color: 'menthe' } as const;
const line = (key: string, over: Partial<FinishedLine> = {}): FinishedLine => ({
  key,
  nickname: key,
  avatar,
  score: 100,
  rank: 1,
  correct: 3,
  played: 5,
  bestStreak: 2,
  ...over,
});

let dir: string;
let now = 1_000_000;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'caboche-stats-'));
  now = 1_000_000;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const store = () => new StatsStore(dir, () => now);

describe('modération des pseudos publics', () => {
  it('masque les insultes, même déguisées ou collées', () => {
    expect(isOffensive('Connard')).toBe(true);
    expect(isOffensive('xXc0nnardXx')).toBe(true);
    expect(isOffensive('gros_FDP')).toBe(true);
    expect(isOffensive('Enculé')).toBe(true);
    expect(publicNickname('salope')).toBe('Pseudo masqué');
  });

  it('laisse passer les pseudos normaux qui contiennent un mot court', () => {
    for (const ok of [
      'Computer',
      'Dickens',
      'Unique',
      'Violette',
      'Pdubois',
      'Jimmy',
      'Chatterton',
    ]) {
      expect(isOffensive(ok), ok).toBe(false);
    }
  });
});

describe('classement', () => {
  it('ne compte rien sans au moins deux appareils qui ont joué', () => {
    const s = store();
    expect(s.record({ durationMs: 60_000, lines: [line('a')] })).toEqual([]);
    // Deux onglets du même appareil comptent pour un.
    expect(s.record({ durationMs: 60_000, lines: [line('a'), line('a', { rank: 2 })] })).toEqual(
      [],
    );
    // Un joueur qui n'a rien tenté ne compte pas.
    expect(s.record({ durationMs: 60_000, lines: [line('a'), line('b', { played: 0 })] })).toEqual(
      [],
    );
    expect(s.totals.games).toBe(0);
  });

  it('additionne parties, victoires, temps et bonnes réponses', () => {
    const s = store();
    s.record({
      durationMs: 90_000,
      lines: [line('a', { score: 300, rank: 1 }), line('b', { score: 200, rank: 2, correct: 1 })],
    });
    s.record({
      durationMs: 60_000,
      lines: [line('a', { score: 0, rank: 1, correct: 0 }), line('b', { score: 0, rank: 1 })],
    });
    const a = s.me('a');
    expect(a).toMatchObject({
      games: 2,
      wins: 1,
      podiums: 1,
      correct: 3,
      points: 300,
      playMs: 150_000,
    });
    // Une partie à 0 point ne donne pas de victoire.
    expect(s.me('b')).toMatchObject({ games: 2, wins: 0, correct: 4 });
    expect(s.totals).toMatchObject({ games: 2, playMs: 150_000, players: 2 });
  });

  it('trie par catégorie, partage les ex aequo et cache les lignes à zéro', () => {
    const s = store();
    s.record({
      durationMs: 1000,
      lines: [line('a', { correct: 5 }), line('b', { rank: 2, correct: 9 })],
    });
    s.record({
      durationMs: 1000,
      lines: [line('c', { correct: 1 }), line('d', { rank: 2, correct: 0 })],
    });
    const wins = s.top('victoires');
    expect(wins.map((l) => [l.nickname, l.rank])).toEqual([
      ['a', 1],
      ['c', 1],
    ]);
    expect(s.top('bonnes').map((l) => l.nickname)).toEqual(['b', 'a', 'c']);
    expect(s.me('d')?.ranks).toMatchObject({ victoires: null, parties: 1, bonnes: null });
    expect(s.me('b')?.ranks.bonnes).toBe(1);
    expect(JSON.stringify(s.top('parties'))).not.toContain('"key"');
  });

  it('limite les parties comptées par heure et par appareil', () => {
    const s = store();
    for (let i = 0; i < STATS_RULES.maxGamesPerHour + 5; i++) {
      s.record({ durationMs: 1000, lines: [line('a'), line(`x${i}`, { rank: 2 })] });
    }
    expect(s.me('a')?.games).toBe(STATS_RULES.maxGamesPerHour);
    now += 3_600_001;
    s.record({ durationMs: 1000, lines: [line('a'), line('y', { rank: 2 })] });
    expect(s.me('a')?.games).toBe(STATS_RULES.maxGamesPerHour + 1);
  });

  it('garde les statistiques après un redémarrage', () => {
    store().record({ durationMs: 5000, lines: [line('a'), line('b', { rank: 2 })] });
    expect(store().me('a')).toMatchObject({ games: 1, wins: 1 });
  });

  it('masque un pseudo insultant dans le classement', () => {
    const s = store();
    s.record({
      durationMs: 5000,
      lines: [line('a', { nickname: 'Connard' }), line('b', { rank: 2 })],
    });
    expect(s.top('parties').map((l) => l.nickname)).toContain('Pseudo masqué');
  });

  it("dérive une clé publique stable sans révéler l'identifiant", () => {
    const secret = 'AbCdEfGhIjKlMnOpQrStUv';
    expect(statsKey(secret)).toBe(statsKey(secret));
    expect(statsKey(secret)).not.toContain(secret);
    expect(statsKey(secret)).toMatch(/^[0-9a-f]{20}$/);
  });
});

describe('censure du chat', () => {
  it('masque les insultes mot par mot et garde le reste', () => {
    expect(censor('espèce de c0nnard !')).toBe('espèce de ••••••• !');
    expect(censor('ntm frère')).toBe('••• frère');
    expect(censor('Dickens et Computer')).toBe('Dickens et Computer');
    expect(censor('putain, merde, raté')).toBe('putain, merde, raté');
  });
});
