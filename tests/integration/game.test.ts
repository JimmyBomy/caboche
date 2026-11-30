import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import { TIMINGS } from '../../server/game/Game.js';
import type { EclairQuestion } from '../../server/questions/schema.js';
import { avatar, createAndEnter, startServer, type AnyAck, type TestServer } from './helpers.js';

const questions: EclairQuestion[] = [
  {
    id: 'test-001',
    mode: 'eclair',
    theme: 'geographie',
    difficulty: 1,
    prompt: 'Quelle est la capitale de l’Australie ?',
    answers: ['Canberra'],
    reject: ['Sydney'],
    fact: 'Compromis entre Sydney et Melbourne.',
    source: 'https://fr.wikipedia.org/wiki/Canberra',
    lang: 'fr',
  },
  {
    id: 'test-002',
    mode: 'eclair',
    theme: 'histoire',
    difficulty: 1,
    prompt: 'Quel fleuve traverse Paris ?',
    answers: ['Seine'],
    source: 'https://fr.wikipedia.org/wiki/Seine',
    lang: 'fr',
  },
];

const saved = { ...TIMINGS };
let t: TestServer;
beforeEach(async () => {
  Object.assign(TIMINGS, { countdownMs: 60, revealMs: 80, intermissionMs: 60, minTryGapMs: 0 });
  t = await startServer({ questions });
});
afterEach(async () => {
  Object.assign(TIMINGS, saved);
  await t.close();
});

function waitGame(socket: Socket, predicate: (s: AnyAck) => boolean, timeoutMs = 3000) {
  return new Promise<AnyAck>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('game:state', listener);
      reject(new Error('État de partie attendu jamais reçu'));
    }, timeoutMs);
    const listener = (state: AnyAck) => {
      if (!predicate(state)) return;
      clearTimeout(timer);
      socket.off('game:state', listener);
      resolve(state);
    };
    socket.on('game:state', listener);
  });
}

async function twoPlayers() {
  const host = await createAndEnter(t, 'Alice');
  const bob = await t.client();
  const joined: AnyAck = await bob.emitWithAck('room:join', {
    code: host.code,
    nickname: 'Bob',
    avatar,
  });
  return { host, bob, bobId: joined.you as string };
}

describe('partie Éclair en direct', () => {
  it('seul l’hôte règle et lance', async () => {
    const { bob } = await twoPlayers();
    const settings: AnyAck = await bob.emitWithAck('game:settings', {
      rounds: 5,
      timeSec: 10,
      difficulty: 'melange',
      themes: [],
    });
    expect(settings).toEqual({ ok: false, error: 'not_host' });
    expect(await bob.emitWithAck('game:start', {})).toEqual({ ok: false, error: 'not_host' });
  });

  it('refuse des réglages hors des choix', async () => {
    const { host } = await twoPlayers();
    const res: AnyAck = await host.socket.emitWithAck('game:settings', {
      rounds: 7,
      timeSec: 10,
      difficulty: 'melange',
      themes: [],
    });
    expect(res).toEqual({ ok: false, error: 'invalid_payload' });
  });

  it('joue une partie complète jusqu’au podium sans jamais fuiter la réponse', async () => {
    const { host, bob, bobId } = await twoPlayers();
    const packets: string[] = [];
    bob.on('game:state', (s: AnyAck) => packets.push(JSON.stringify(s)));

    const set: AnyAck = await host.socket.emitWithAck('game:settings', {
      rounds: 5,
      timeSec: 10,
      difficulty: 'melange',
      themes: [],
    });
    expect(set.ok).toBe(true);

    const firstQuestion = waitGame(bob, (s) => s.phase === 'question' && s.round === 1);
    expect(await host.socket.emitWithAck('game:start', {})).toEqual({ ok: true });
    const q1 = await firstQuestion;
    expect(q1.rounds).toBe(2);
    const answer = q1.question.prompt.includes('Australie') ? 'Canberra' : 'Seine';
    const other = answer === 'Canberra' ? 'Seine' : 'Canberra';

    // Pendant la question, aucun paquet ne contient la réponse.
    expect(packets.join('\n')).not.toContain(answer);

    const wrong: AnyAck = await bob.emitWithAck('game:answer', { text: 'Sydney' });
    expect(wrong).toMatchObject({ ok: true, result: 'wrong', triesLeft: 4 });

    const good: AnyAck = await bob.emitWithAck('game:answer', { text: answer.toLowerCase() });
    expect(good).toMatchObject({ ok: true, result: 'correct', rank: 1 });
    expect(good.gain).toBeGreaterThanOrEqual(110);
    expect(await bob.emitWithAck('game:answer', { text: answer })).toEqual({
      ok: false,
      error: 'already_found',
    });
    expect(packets.join('\n')).not.toContain(answer);

    const reveal = waitGame(bob, (s) => s.phase === 'reveal');
    const hostGood: AnyAck = await host.socket.emitWithAck('game:answer', { text: answer });
    expect(hostGood).toMatchObject({ result: 'correct', rank: 2 });
    const r1 = await reveal;
    expect(r1.reveal.answer).toBe(answer);
    expect(r1.reveal.results.map((r: AnyAck) => r.id)[0]).toBe(bobId);

    await waitGame(bob, (s) => s.phase === 'question' && s.round === 2);
    const podium = waitGame(bob, (s) => s.phase === 'podium');
    await bob.emitWithAck('game:answer', { text: other });
    await host.socket.emitWithAck('game:answer', { text: other });
    const final = await podium;
    expect(final.leaderboard[0].id).toBe(bobId);
    expect(final.leaderboard[0].rank).toBe(1);
    expect(final.stats.fastest).not.toBeNull();

    // Rejouer garde le salon et repart sur une partie.
    const again = waitGame(bob, (s) => s.phase === 'countdown');
    expect(await host.socket.emitWithAck('game:restart', {})).toEqual({ ok: true });
    await again;
    expect(await host.socket.emitWithAck('game:lobby', {})).toEqual({ ok: true });
  });

  it('limite les essais à 5 par question', async () => {
    const { host, bob } = await twoPlayers();
    const q = waitGame(bob, (s) => s.phase === 'question');
    await host.socket.emitWithAck('game:start', {});
    await q;
    for (let i = 0; i < 5; i++) await bob.emitWithAck('game:answer', { text: `faux ${i}` });
    expect(await bob.emitWithAck('game:answer', { text: 'encore' })).toEqual({
      ok: false,
      error: 'no_tries_left',
    });
  });

  it('un joueur qui revient en pleine question retrouve la partie', async () => {
    const { host } = await twoPlayers();
    const q = waitGame(host.socket, (s) => s.phase === 'question');
    await host.socket.emitWithAck('game:start', {});
    await q;
    host.socket.disconnect();
    const back = await t.client();
    const res: AnyAck = await back.emitWithAck('room:join', {
      code: host.code,
      nickname: 'Alice',
      avatar,
      token: host.token,
    });
    expect(res.ok).toBe(true);
    expect(res.game.phase).toBe('question');
    expect(res.me).toEqual({ found: false, triesLeft: 5 });
    expect(JSON.stringify(res)).not.toMatch(/Canberra|Seine/);
  });

  it('ne ressert pas d’abord une question qu’un joueur a déjà vue sur son appareil', async () => {
    for (let round = 0; round < 6; round++) {
      const host = await createAndEnter(t, 'Alice');
      const bob = await t.client();
      await bob.emitWithAck('room:join', {
        code: host.code,
        nickname: 'Bob',
        avatar,
        seen: ['test-001'],
      });
      const q = waitGame(bob, (s) => s.phase === 'question' && s.round === 1);
      await host.socket.emitWithAck('game:start', {});
      const state = await q;
      expect(state.question.id).toBe('test-002');
      host.socket.disconnect();
      bob.disconnect();
    }
  });
});
