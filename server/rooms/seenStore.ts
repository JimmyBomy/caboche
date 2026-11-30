import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Questions gardées par pseudo, des plus anciennes aux plus récentes. */
const MAX_PER_PLAYER = 4000;
const MAX_PLAYERS = 5000;

/**
 * Mémoire des questions déjà vues, côté serveur, par pseudo. Elle complète la mémoire de
 * l'appareil (`caboche:vues`) : un joueur qui change de navigateur, joue en navigation
 * privée ou dans une source de stream retrouve quand même des questions neuves.
 * Deux joueurs au même pseudo partagent cette mémoire : au pire, ils voient d'autres questions.
 */
export class SeenStore {
  private data = new Map<string, string[]>();
  private readonly file: string | null;
  private timer: NodeJS.Timeout | null = null;

  constructor(dir: string | null) {
    this.file = dir ? join(dir, 'vues.json') : null;
    if (!dir || !this.file) return;
    try {
      mkdirSync(dir, { recursive: true });
      if (existsSync(this.file)) {
        const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, unknown>;
        for (const [key, ids] of Object.entries(parsed)) {
          if (Array.isArray(ids))
            this.data.set(
              key,
              ids.filter((x) => typeof x === 'string'),
            );
        }
      }
    } catch {
      console.warn('vues.json illisible, mémoire des questions reprise à zéro');
    }
  }

  static key(nickname: string): string {
    return nickname
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '');
  }

  get(nickname: string): string[] {
    return this.data.get(SeenStore.key(nickname)) ?? [];
  }

  add(nicknames: Iterable<string>, ids: readonly string[]): void {
    for (const nickname of nicknames) {
      const key = SeenStore.key(nickname);
      if (!key) continue;
      const fresh = new Set(ids);
      const list = (this.data.get(key) ?? []).filter((id) => !fresh.has(id));
      list.push(...ids);
      // Réinsérer la clé la place en dernier : les pseudos inactifs partent en premier.
      this.data.delete(key);
      this.data.set(key, list.slice(-MAX_PER_PLAYER));
    }
    while (this.data.size > MAX_PLAYERS) {
      const oldest = this.data.keys().next().value;
      if (oldest === undefined) break;
      this.data.delete(oldest);
    }
    this.scheduleSave();
  }

  private scheduleSave(): void {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.save();
    }, 2000);
    this.timer.unref();
  }

  save(): void {
    if (!this.file) return;
    try {
      const tmp = `${this.file}.tmp`;
      writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.data)));
      renameSync(tmp, this.file);
    } catch {
      console.warn('Mémoire des questions non enregistrée sur disque');
    }
  }
}
