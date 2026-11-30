import { scryptSync, timingSafeEqual } from 'node:crypto';
import express, { type Express, type Request } from 'express';
import { config } from '../config.js';
import { rememberAnswers } from '../game/matcher.js';
import type { EclairQuestion } from '../questions/schema.js';
import { reviewSchema, suggestionInputSchema, type SuggestionStore } from './store.js';

/** Fenêtre glissante très simple : au plus `max` actions par `windowMs` et par adresse. */
function limiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (key: string, now = Date.now()): boolean => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) hits.clear();
    return true;
  };
}

function clientIp(req: Request): string {
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf) return cf;
  const real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real) return real;
  return req.socket.remoteAddress ?? '?';
}

export function checkAdminPassword(password: string, stored = config.adminHash): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash || !password) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = scryptSync(password, salt, expected.length);
  return timingSafeEqual(actual, expected);
}

/**
 * Propositions de questions : n'importe qui propose, seul l'admin valide.
 * Une proposition acceptée rejoint tout de suite la banque (`bank`).
 */
export function registerSuggestionRoutes(
  app: Express,
  store: SuggestionStore,
  bank: EclairQuestion[],
  adminHash: string = config.adminHash,
): void {
  const json = express.json({ limit: '4kb' });
  const canSuggest = limiter(5, 10 * 60_000);
  const canTryAdmin = limiter(10, 10 * 60_000);

  const syncBank = () => {
    for (let i = bank.length - 1; i >= 0; i--) {
      if (bank[i]?.id.startsWith('prop-')) bank.splice(i, 1);
    }
    bank.push(...store.accepted());
    rememberAnswers(bank);
  };
  syncBank();

  app.post('/api/suggestions', json, (req, res) => {
    const parsed = suggestionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'invalid' });
      return;
    }
    if (!canSuggest(clientIp(req))) {
      res.status(429).json({ ok: false, error: 'too_many' });
      return;
    }
    store.add(parsed.data);
    res.json({ ok: true });
  });

  const admin = (req: Request): boolean => {
    const password = req.headers['x-admin-password'];
    if (typeof password !== 'string') return false;
    if (!canTryAdmin(clientIp(req))) return false;
    return checkAdminPassword(password, adminHash);
  };

  app.get('/api/admin/suggestions', (req, res) => {
    if (!admin(req)) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    res.json({ ok: true, items: store.list() });
  });

  app.post('/api/admin/suggestions/:id', json, (req, res) => {
    if (!admin(req)) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'invalid' });
      return;
    }
    const item = store.review(req.params.id ?? '', parsed.data);
    if (!item) {
      res.status(404).json({ ok: false, error: 'not_found' });
      return;
    }
    syncBank();
    res.json({ ok: true, item });
  });
}
