import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { THEMES, eclairQuestionSchema, type EclairQuestion } from '../questions/schema.js';

/** Ce qu'un joueur envoie depuis la page « Proposer une question ». */
export const suggestionInputSchema = z
  .object({
    prompt: z.string().trim().min(10).max(220),
    answers: z.string().trim().min(1).max(200),
    theme: z.enum(THEMES),
    source: z.string().trim().max(300).optional().default(''),
    author: z.string().trim().max(32).optional().default(''),
  })
  .strict();

export type SuggestionInput = z.infer<typeof suggestionInputSchema>;
export type SuggestionStatus = 'pending' | 'accepted' | 'rejected';

export interface Suggestion extends SuggestionInput {
  id: string;
  createdAt: string;
  status: SuggestionStatus;
  difficulty: 1 | 2 | 3;
}

/** Modifications que l'admin peut faire avant de valider. */
export const reviewSchema = z
  .object({
    status: z.enum(['accepted', 'rejected', 'pending']),
    prompt: z.string().trim().min(10).max(220).optional(),
    answers: z.string().trim().min(1).max(200).optional(),
    theme: z.enum(THEMES).optional(),
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  })
  .strict();

/** « Canberra ; canbera » ou « Canberra, Camberra » : les réponses acceptées, séparées. */
export function splitAnswers(raw: string): string[] {
  return raw
    .split(/[;\n,]/)
    .map((a) => a.trim())
    .filter(Boolean)
    .slice(0, 8);
}

export function toQuestion(s: Suggestion): EclairQuestion | null {
  const source = /^https?:\/\//.test(s.source) ? s.source : 'https://caboche.jimmybomy.fr/proposer';
  const parsed = eclairQuestionSchema.safeParse({
    id: `prop-${s.id}`,
    mode: 'eclair',
    theme: s.theme,
    difficulty: s.difficulty,
    prompt: s.prompt,
    answers: splitAnswers(s.answers),
    source,
    lang: 'fr',
  });
  return parsed.success ? parsed.data : null;
}

/** Les propositions, dans un fichier JSON du dossier de données du serveur. */
export class SuggestionStore {
  private items: Suggestion[] = [];
  private readonly file: string;
  private writable = true;

  constructor(dir: string) {
    this.file = join(dir, 'suggestions.json');
    try {
      mkdirSync(dir, { recursive: true });
    } catch {
      // Dossier impossible à créer : on garde les propositions en mémoire plutôt que de planter.
      this.writable = false;
      console.warn(`Propositions non enregistrées sur disque : ${dir} inaccessible`);
    }
    if (existsSync(this.file)) {
      try {
        this.items = JSON.parse(readFileSync(this.file, 'utf8')) as Suggestion[];
      } catch {
        this.items = [];
      }
    }
  }

  list(): Suggestion[] {
    return [...this.items].reverse();
  }

  get pendingCount(): number {
    return this.items.filter((s) => s.status === 'pending').length;
  }

  add(input: SuggestionInput): Suggestion {
    const suggestion: Suggestion = {
      ...input,
      id: randomBytes(6).toString('hex'),
      createdAt: new Date().toISOString(),
      status: 'pending',
      difficulty: 2,
    };
    this.items.push(suggestion);
    this.save();
    return suggestion;
  }

  review(id: string, change: z.infer<typeof reviewSchema>): Suggestion | null {
    const item = this.items.find((s) => s.id === id);
    if (!item) return null;
    Object.assign(item, change);
    this.save();
    return item;
  }

  accepted(): EclairQuestion[] {
    return this.items
      .filter((s) => s.status === 'accepted')
      .map(toQuestion)
      .filter((q): q is EclairQuestion => q !== null);
  }

  private save(): void {
    if (!this.writable) return;
    const tmp = `${this.file}.tmp`;
    try {
      writeFileSync(tmp, JSON.stringify(this.items, null, 1));
      renameSync(tmp, this.file);
    } catch (error) {
      console.warn('Propositions non enregistrées sur disque', error);
    }
  }
}
