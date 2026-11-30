import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rememberAnswers } from '../game/matcher.js';
import { eclairFileSchema, type EclairQuestion } from './schema.js';

/** Dossier `data/questions`, que le serveur tourne depuis les sources ou depuis `dist`. */
function questionsDir(): string {
  let dir = fileURLToPath(new URL('.', import.meta.url));
  for (let i = 0; i < 4; i++) {
    const candidate = join(dir, 'data', 'questions');
    try {
      readdirSync(candidate);
      return candidate;
    } catch {
      dir = join(dir, '..');
    }
  }
  throw new Error('Dossier data/questions introuvable');
}

/** Charge et valide toutes les questions Éclair. Plante au démarrage si un fichier est invalide. */
export function loadEclairQuestions(dir = join(questionsDir(), 'eclair')): EclairQuestion[] {
  const all: EclairQuestion[] = [];
  const ids = new Set<string>();
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    const parsed = eclairFileSchema.safeParse(JSON.parse(readFileSync(join(dir, file), 'utf8')));
    if (!parsed.success) {
      throw new Error(`Questions invalides dans ${file} : ${parsed.error.message}`);
    }
    for (const q of parsed.data.questions) {
      if (ids.has(q.id)) throw new Error(`Identifiant en double : ${q.id} (${file})`);
      ids.add(q.id);
      all.push({ ...q, mode: 'eclair', theme: parsed.data.theme, lang: 'fr' });
    }
  }
  rememberAnswers(all);
  return all;
}
