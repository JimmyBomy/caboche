import { z } from 'zod';
import { THEMES } from '../questions/schema.js';

export const ROUND_CHOICES = [5, 10, 15, 20, 30] as const;
export const TIME_CHOICES = [10, 15, 20, 30] as const;
export const DIFFICULTY_CHOICES = ['melange', 'facile', 'normal', 'corse'] as const;

const oneOf = <T extends number>(values: readonly T[]) =>
  z.number().refine((n): n is T => (values as readonly number[]).includes(n));

export const settingsSchema = z
  .object({
    rounds: oneOf(ROUND_CHOICES),
    timeSec: oneOf(TIME_CHOICES),
    difficulty: z.enum(DIFFICULTY_CHOICES),
    /** Vide = tous les thèmes. */
    themes: z.array(z.enum(THEMES)).max(THEMES.length),
  })
  .strict();

export type GameSettings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: GameSettings = {
  rounds: 15,
  timeSec: 15,
  difficulty: 'melange',
  themes: [],
};
