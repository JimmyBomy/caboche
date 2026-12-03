import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadEclairQuestions } from '../../server/questions/loader.js';
import { matchAnswer, normalize } from '../../server/game/matcher.js';
import { drawQuestions } from '../../server/game/Game.js';
import { THEMES } from '../../server/questions/schema.js';
import type { GameSettings } from '../../server/game/settings.js';

const bank = loadEclairQuestions();

describe('banque de questions Éclair', () => {
  it('chaque image existe', () => {
    for (const q of bank) {
      if (q.image) expect(existsSync(`client/img/q/${q.image.file}`), q.id).toBe(true);
    }
  });

  it('se charge, au moins 300 questions sur tous les thèmes', () => {
    expect(bank.length).toBeGreaterThanOrEqual(300);
    for (const theme of THEMES) expect(bank.some((q) => q.theme === theme)).toBe(true);
  });

  it('chaque réponse acceptée est reconnue, chaque refus est refusé', () => {
    for (const q of bank) {
      for (const a of q.answers) expect(matchAnswer(a, q), `${q.id} : ${a}`).toBe('correct');
      for (const r of q.reject ?? [])
        expect(matchAnswer(r, q), `${q.id} refuse ${r}`).toBe('wrong');
    }
  });

  it('aucune question en double, aucune réponse vide après normalisation', () => {
    const prompts = new Set<string>();
    for (const q of bank) {
      const key = normalize(q.prompt) + (q.image?.file ?? '');
      expect(prompts.has(key), q.id).toBe(false);
      prompts.add(key);
      for (const a of q.answers) expect(normalize(a), q.id).not.toBe('');
    }
  });

  it('le tirage respecte thèmes, nombre et graine', () => {
    const settings: GameSettings = {
      rounds: 10,
      timeSec: 15,
      difficulty: 'melange',
      themes: ['sport', 'cinema'],
    };
    const a = drawQuestions(bank, settings, new Map(), 42);
    const b = drawQuestions(bank, settings, new Map(), 42);
    expect(a.map((q) => q.id)).toEqual(b.map((q) => q.id));
    expect(a).toHaveLength(10);
    expect(new Set(a.map((q) => q.id)).size).toBe(10);
    expect(a.every((q) => q.theme === 'sport' || q.theme === 'cinema')).toBe(true);
  });

  it('le thème Ardennes reste rare quand tous les thèmes sont joués', () => {
    const settings: GameSettings = { rounds: 30, timeSec: 15, difficulty: 'melange', themes: [] };
    let games = 0;
    for (let g = 0; g < 300; g++) {
      const n = drawQuestions(bank, settings, new Map(), g).filter(
        (q) => q.theme === 'ardennes',
      ).length;
      expect(n).toBeLessThanOrEqual(1);
      if (n) games++;
    }
    expect(games).toBeGreaterThan(50);
    expect(games).toBeLessThan(150);
    const seul: GameSettings = { ...settings, rounds: 10, themes: ['ardennes'] };
    expect(drawQuestions(bank, seul, new Map(), 1)).toHaveLength(10);
  });

  it('le tirage évite les questions récentes quand il le peut', () => {
    const settings: GameSettings = {
      rounds: 5,
      timeSec: 15,
      difficulty: 'melange',
      themes: ['sport'],
    };
    const first = drawQuestions(bank, settings, new Map(), 1);
    const second = drawQuestions(bank, settings, new Map(first.map((q) => [q.id, 1])), 2);
    expect(second.some((q) => first.includes(q))).toBe(false);
  });

  it('en enchaînant les parties, aucune question ne revient avant que la banque soit épuisée', () => {
    const settings: GameSettings = { rounds: 15, timeSec: 15, difficulty: 'melange', themes: [] };
    const seen = new Map<string, number>();
    // Sur la toute fin, les questions neuves restantes sont dans peu de thèmes : le tirage
    // préfère alors ressortir une question plutôt que d'enchaîner deux fois le même thème.
    const games = Math.floor((bank.length / settings.rounds) * 0.9);
    for (let g = 0; g < games; g++) {
      const drawn = drawQuestions(bank, settings, seen, g + 7);
      expect(drawn).toHaveLength(15);
      for (const q of drawn) {
        expect(seen.has(q.id)).toBe(false);
        seen.set(q.id, 1);
      }
    }
    // Banque épuisée : la partie suivante est quand même complète.
    expect(drawQuestions(bank, settings, seen, 99)).toHaveLength(15);
  });

  it('une question jamais vue passe avant une question du bon niveau déjà vue', () => {
    const settings: GameSettings = {
      rounds: 5,
      timeSec: 15,
      difficulty: 'facile',
      themes: ['sport'],
    };
    const easy = bank.filter((q) => q.theme === 'sport' && q.difficulty === 1);
    const seen = new Map(easy.map((q) => [q.id, 1]));
    const drawn = drawQuestions(bank, settings, seen, 3);
    expect(drawn.every((q) => !seen.has(q.id))).toBe(true);
  });

  it("deux questions de suite n'ont jamais le même thème", () => {
    for (const themes of [
      [],
      ['sport', 'cinema'],
      ['sport', 'cinema', 'histoire'],
    ] as GameSettings['themes'][]) {
      const settings: GameSettings = { rounds: 20, timeSec: 15, difficulty: 'normal', themes };
      const seen = new Map<string, number>();
      for (let g = 0; g < 30; g++) {
        const drawn = drawQuestions(bank, settings, seen, g + 11);
        const themesInOrder = drawn.map((q) => q.theme);
        themesInOrder.forEach((th, i) => expect(th).not.toBe(themesInOrder[i - 1]));
        if (themes.length === 0) expect(new Set(drawn.map((q) => q.theme)).size).toBe(20);
        for (const q of drawn) seen.set(q.id, (seen.get(q.id) ?? 0) + 1);
      }
    }
  });

  it('à vue égale, le bon niveau passe en premier', () => {
    const settings: GameSettings = { rounds: 5, timeSec: 15, difficulty: 'corse', themes: [] };
    const drawn = drawQuestions(bank, settings, new Map(), 5);
    expect(drawn.every((q) => q.difficulty === 3)).toBe(true);
  });
});

describe('plusieurs parties d’affilée avec les mêmes appareils', () => {
  it.each(['melange', 'facile', 'normal', 'corse'] as const)(
    'aucune question déjà vue ne revient (%s)',
    (difficulty) => {
      // Quatre appareils ; le premier a déjà joué ailleurs (300 questions vues seul).
      const devices = [0, 1, 2, 3].map(() => new Set<string>());
      for (const q of bank.slice(0, 300)) devices[0]?.add(q.id);
      const settings: GameSettings = { rounds: 15, timeSec: 15, difficulty, themes: [] };
      for (let g = 0; g < 60; g++) {
        // Ce que le salon envoie au tirage : combien d'appareils présents ont vu chaque question.
        const seen = new Map<string, number>();
        for (const d of devices) for (const id of d) seen.set(id, (seen.get(id) ?? 0) + 1);
        const drawn = drawQuestions(bank, settings, seen, 500 + g);
        expect(drawn).toHaveLength(15);
        for (const q of drawn) {
          expect(devices.some((d) => d.has(q.id))).toBe(false);
          for (const d of devices) d.add(q.id);
        }
      }
    },
  );
});

describe('images', () => {
  it('le nom du fichier image ne contient jamais la réponse', () => {
    for (const q of bank) {
      if (!q.image) continue;
      const file = normalize(q.image.file);
      for (const a of q.answers) {
        const n = normalize(a).replace(/ /g, '');
        if (n.length >= 3) expect(file.replace(/ /g, ''), q.id).not.toContain(n);
      }
    }
  });
});

describe('thème de révision wr308d', () => {
  it('ne sort jamais dans « Tous les thèmes », seulement si on le coche', () => {
    const tous = drawQuestions(
      bank,
      { timeSec: 15, difficulty: 'melange' as const, rounds: 30, themes: [] },
      new Map(),
      7,
    );
    expect(tous.some((q) => q.theme === 'wr308d')).toBe(false);
    const seul = drawQuestions(
      bank,
      { timeSec: 15, difficulty: 'melange' as const, rounds: 10, themes: ['wr308d'] },
      new Map(),
      7,
    );
    expect(seul.length).toBe(10);
    expect(seul.every((q) => q.theme === 'wr308d')).toBe(true);
  });
});
