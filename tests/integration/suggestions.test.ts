import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startServer, type TestServer } from './helpers.js';

const password = 'motdepasse-de-test';
const salt = randomBytes(16).toString('hex');
const adminHash = `${salt}:${scryptSync(password, salt, 32).toString('hex')}`;

let t: TestServer;
let dir: string;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'caboche-'));
  t = await startServer({ dataDir: dir, adminHash });
});
afterEach(async () => {
  await t.close();
  rmSync(dir, { recursive: true, force: true });
});

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(t.url + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

const question = {
  prompt: 'Quel fleuve passe à Charleville-Mézières ?',
  answers: 'Meuse, La Meuse',
  theme: 'ardennes',
  source: '',
  author: 'Rawzix',
};

describe('propositions de questions', () => {
  it('accepte une proposition valide et refuse le reste', async () => {
    expect((await post('/api/suggestions', question)).status).toBe(200);
    expect((await post('/api/suggestions', { ...question, prompt: 'court' })).status).toBe(400);
    expect((await post('/api/suggestions', { ...question, theme: 'nimporte' })).status).toBe(400);
  });

  it('limite à 5 propositions par 10 minutes', async () => {
    for (let i = 0; i < 5; i++) await post('/api/suggestions', question);
    expect((await post('/api/suggestions', question)).status).toBe(429);
  });

  it("l'admin voit, corrige et met en jeu une proposition", async () => {
    await post('/api/suggestions', question);
    expect((await fetch(`${t.url}/api/admin/suggestions`)).status).toBe(401);
    const wrong = await fetch(`${t.url}/api/admin/suggestions`, {
      headers: { 'X-Admin-Password': 'pas ça' },
    });
    expect(wrong.status).toBe(401);

    const auth = { 'X-Admin-Password': password };
    const list = await (await fetch(`${t.url}/api/admin/suggestions`, { headers: auth })).json();
    expect(list.items).toHaveLength(1);
    const id = list.items[0].id;
    const before = await (await fetch(`${t.url}/api/catalog`)).json();

    const res = await post(
      `/api/admin/suggestions/${id}`,
      { status: 'accepted', difficulty: 1 },
      auth,
    );
    expect(res.status).toBe(200);
    const after = await (await fetch(`${t.url}/api/catalog`)).json();
    expect(after.total).toBe(before.total + 1);

    await post(`/api/admin/suggestions/${id}`, { status: 'rejected' }, auth);
    const back = await (await fetch(`${t.url}/api/catalog`)).json();
    expect(back.total).toBe(before.total);
  });
});
