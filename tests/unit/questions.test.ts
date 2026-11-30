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
    const a = drawQuestions(bank, settings, new Set(), 42);
    const b = drawQuestions(bank, settings, new Set(), 42);
    expect(a.map((q) => q.id)).toEqual(b.map((q) => q.id));
    expect(a).toHaveLength(10);
    expect(new Set(a.map((q) => q.id)).size).toBe(10);
    expect(a.every((q) => q.theme === 'sport' || q.theme === 'cinema')).toBe(true);
  });

  it('le tirage évite les questions récentes quand il le peut', () => {
    const settings: GameSettings = {
      rounds: 5,
      timeSec: 15,
      difficulty: 'melange',
      themes: ['sport'],
    };
    const first = drawQuestions(bank, settings, new Set(), 1);
    const second = drawQuestions(bank, settings, new Set(first.map((q) => q.id)), 2);
    expect(second.some((q) => first.includes(q))).toBe(false);
  });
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
