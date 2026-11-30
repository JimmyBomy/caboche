import express, { type Express } from 'express';
import { z } from 'zod';
import { RANKINGS, statsKey, type StatsStore } from './store.js';

const meSchema = z.object({ player: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }).strict();

/** Classement public, et la ligne d'un joueur retrouvée grâce à l'identifiant de son appareil. */
export function registerStatsRoutes(app: Express, stats: StatsStore): void {
  app.get('/api/classement', (req, res) => {
    const by = z.enum(RANKINGS).catch('victoires').parse(req.query.par);
    res.setHeader('Cache-Control', 'no-cache');
    res.json({ by, totals: stats.totals, lines: stats.top(by) });
  });

  // POST pour que l'identifiant de l'appareil ne finisse ni dans une URL ni dans un journal.
  app.post('/api/classement/moi', express.json({ limit: '1kb' }), (req, res) => {
    const parsed = meSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'invalid' });
      return;
    }
    res.json({ ok: true, me: stats.me(statsKey(parsed.data.player)) });
  });
}
