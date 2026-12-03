import { z } from 'zod';

export const THEMES = [
  'geographie',
  'histoire',
  'sciences',
  'cinema',
  'musique',
  'sport',
  'jeux-video',
  'internet',
  'langue',
  'gastronomie',
  'art',
  'ardennes',
  'streaming',
  'animaux',
  'marques',
  'monuments',
  'france',
  'mythologie',
  'espace',
  'corps',
  'inventions',
  'bd',
  'transports',
  'nature',
  'jeux',
  'fetes',
  'langues',
  'maths',
  'philo',
  'religions',
  'mode',
  'pays',
  'regions',
  'wr308d',
] as const;
export type Theme = (typeof THEMES)[number];

/** Thèmes de révision : jamais tirés dans « Tous les thèmes », seulement si l'hôte les coche. */
export const HORS_TIRAGE_GENERAL: ReadonlySet<Theme> = new Set<Theme>(['wr308d']);

export const DIFFICULTIES = [1, 2, 3] as const;

export const eclairQuestionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    mode: z.literal('eclair'),
    theme: z.enum(THEMES),
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    prompt: z.string().min(8).max(220),
    answers: z.array(z.string().min(1)).min(1),
    reject: z.array(z.string().min(1)).optional(),
    lastNameOk: z.boolean().optional(),
    /** La réponse est un nom (personne, personnage) : une petite faute de frappe passe. */
    person: z.boolean().optional(),
    fact: z.string().max(240).optional(),
    /** Image de la question (photo, drapeau, tableau), toujours libre de droits et créditée. */
    image: z
      .object({
        file: z.string().regex(/^[a-z0-9-]+\.(webp|svg)$/),
        alt: z.string().min(3).max(120),
        credit: z.string().min(1).max(160),
        license: z.string().min(2).max(80),
      })
      .strict()
      .optional(),
    source: z.string().url(),
    lang: z.literal('fr'),
  })
  .strict();

export type EclairQuestion = z.infer<typeof eclairQuestionSchema>;

/** Format compact des fichiers : le thème et la langue sont donnés une fois par fichier. */
export const eclairFileSchema = z
  .object({
    theme: z.enum(THEMES),
    questions: z.array(eclairQuestionSchema.omit({ theme: true, mode: true, lang: true }).strict()),
  })
  .strict();
