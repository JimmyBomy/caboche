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
  Object.assign(TIMINGS, { countdownMs: 60, revealMs: 80, minTryGapMs: 0 });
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

  it('accepte une mémoire d’appareil pleine (3 000 questions vues)', async () => {
    const host = await createAndEnter(t, 'Alice');
    const bob = await t.client();
    const seen = Array.from(
      { length: 3000 },
      (_, i) => `img-drapeau-question-${String(i).padStart(4, '0')}`,
    );
    const res: AnyAck = await bob.emitWithAck('room:join', {
      code: host.code,
      nickname: 'Bob',
      avatar,
      seen,
    });
    expect(res.ok).toBe(true);
    expect(bob.connected).toBe(true);
  });

  it('se souvient des questions vues par pseudo, même sans la mémoire de l’appareil', async () => {
    const many: EclairQuestion[] = Array.from({ length: 30 }, (_, i) => ({
      ...(questions[1] as EclairQuestion),
      id: `big-${String(i).padStart(3, '0')}`,
      prompt: `Question numéro ${i} pour le test ?`,
    }));
    const own = await startServer({ questions: many });
    try {
      const seen = new Set<string>();
      for (let round = 0; round < 5; round++) {
        // Chaque partie dans un nouveau salon, depuis un navigateur sans mémoire.
        const host = await createAndEnter(own, round % 2 ? 'alice' : 'Alice');
        await host.socket.emitWithAck('game:settings', {
          rounds: 5,
          timeSec: 15,
          difficulty: 'melange',
          themes: [],
        });
        const q = waitGame(host.socket, (s) => s.phase === 'question' && s.round === 1);
        await host.socket.emitWithAck('game:start', {});
        const id = (await q).question.id as string;
        expect(seen.has(id)).toBe(false);
        seen.add(id);
        host.socket.disconnect();
      }
    } finally {
      await own.close();
    }
  });

  it('ne ressert pas d’abord une question qu’un joueur a déjà vue sur son appareil', async () => {
    for (let round = 0; round < 6; round++) {
      // Pseudos neufs à chaque tour : seule la mémoire de l'appareil de Bob joue ici.
      const host = await createAndEnter(t, `Alice${round}`);
      const bob = await t.client();
      await bob.emitWithAck('room:join', {
        code: host.code,
        nickname: `Bob${round}`,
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
  it('montre les réponses fausses à tout le monde, jamais la bonne avant la révélation', async () => {
    const { host, bob, bobId } = await twoPlayers();
    const packets: string[] = [];
    host.socket.on('game:state', (s: AnyAck) => packets.push(JSON.stringify(s)));
    const q = waitGame(bob, (s) => s.phase === 'question');
    await host.socket.emitWithAck('game:start', {});
    const state = await q;
    const answer = state.question.prompt.includes('Australie') ? 'Canberra' : 'Seine';

    const seen = waitGame(host.socket, (s) => s.guesses.some((g: AnyAck) => g.text === 'Lyon'));
    await bob.emitWithAck('game:answer', { text: 'Lyon' });
    const withWrong = await seen;
    expect(withWrong.guesses).toEqual([
      { id: bobId, text: 'Lyon', verdict: 'wrong', tries: 1, at: expect.any(Number) },
    ]);

    // Un « Presque ! » et une réponse qui contient la bonne restent masqués.
    const near = answer === 'Canberra' ? 'Kanbeerro' : 'Seinnne';
    const close = waitGame(host.socket, (s) => s.guesses[0]?.verdict === 'close');
    await bob.emitWithAck('game:answer', { text: near });
    expect((await close).guesses[0].text).toBeNull();
    const contains = waitGame(host.socket, (s) => s.guesses[0]?.tries === 3);
    await bob.emitWithAck('game:answer', { text: `${answer} city` });
    expect((await contains).guesses[0]).toMatchObject({ text: null, verdict: 'wrong' });

    const found = waitGame(host.socket, (s) => s.guesses[0]?.verdict === 'correct');
    await bob.emitWithAck('game:answer', { text: answer });
    expect((await found).guesses[0].text).toBeNull();
    expect(packets.join('\n').toLowerCase()).not.toContain(answer.toLowerCase());

    // À la révélation, chacun voit ce que les autres ont tapé.
    const reveal = waitGame(host.socket, (s) => s.phase === 'reveal');
    await host.socket.emitWithAck('game:answer', { text: 'Marseille' });
    await host.socket.emitWithAck('game:answer', { text: answer });
    const r = await reveal;
    expect(r.guesses.map((g: AnyAck) => g.text)).toEqual([answer, answer]);
  });
});

describe('chat du salon', () => {
  it('diffuse un message à tout le salon et le garde pour qui arrive', async () => {
    const { host, bob } = await twoPlayers();
    const got = new Promise<AnyAck>((resolve) => host.socket.once('chat:message', resolve));
    expect(await bob.emitWithAck('chat:send', { text: '  salut   la <b>table</b> ' })).toEqual({
      ok: true,
    });
    const message = await got;
    expect(message).toMatchObject({ nickname: 'Bob', text: 'salut la <b>table</b>' });

    const late = await t.client();
    const joined: AnyAck = await late.emitWithAck('room:join', {
      code: host.code,
      nickname: 'Chloé',
      avatar,
    });
    expect(joined.chat.map((m: AnyAck) => m.text)).toEqual(['salut la <b>table</b>']);
  });

  it('masque les insultes, refuse les messages vides et trop longs', async () => {
    const { host, bob } = await twoPlayers();
    const got = new Promise<AnyAck>((resolve) => host.socket.once('chat:message', resolve));
    await bob.emitWithAck('chat:send', { text: 'espèce de connard' });
    expect((await got).text).toBe('espèce de •••••••');
    expect(await bob.emitWithAck('chat:send', { text: '   ' })).toMatchObject({
      error: 'chat_empty',
    });
    expect(await bob.emitWithAck('chat:send', { text: 'x'.repeat(401) })).toMatchObject({
      error: 'invalid_payload',
    });
  });

  it('limite le débit', async () => {
    const { bob } = await twoPlayers();
    expect(await bob.emitWithAck('chat:send', { text: 'un' })).toEqual({ ok: true });
    expect(await bob.emitWithAck('chat:send', { text: 'deux' })).toEqual({
      ok: false,
      error: 'chat_too_fast',
    });
  });

  it('bloque un message qui donne la réponse pendant la question', async () => {
    const { host, bob } = await twoPlayers();
    const q = waitGame(bob, (s) => s.phase === 'question');
    await host.socket.emitWithAck('game:start', {});
    const state = await q;
    const answer = state.question.prompt.includes('Australie') ? 'canbera' : 'la seine';
    expect(await bob.emitWithAck('chat:send', { text: `facile c'est ${answer} !` })).toEqual({
      ok: false,
      error: 'chat_spoiler',
    });
    expect(await bob.emitWithAck('chat:send', { text: 'aucune idée' })).toEqual({ ok: true });
  });

  it('l’hôte peut couper et rendre le chat à un joueur', async () => {
    const { host, bob, bobId } = await twoPlayers();
    expect(await bob.emitWithAck('room:mute', { id: bobId, muted: true })).toMatchObject({
      error: 'not_host',
    });
    const state = new Promise<AnyAck>((resolve) => bob.once('room:state', resolve));
    expect(await host.socket.emitWithAck('room:mute', { id: bobId, muted: true })).toEqual({
      ok: true,
    });
    expect((await state).players.find((p: AnyAck) => p.id === bobId).muted).toBe(true);
    expect(await bob.emitWithAck('chat:send', { text: 'coucou' })).toEqual({
      ok: false,
      error: 'muted',
    });
    await host.socket.emitWithAck('room:mute', { id: bobId, muted: false });
    expect(await bob.emitWithAck('chat:send', { text: 'merci' })).toEqual({ ok: true });
  });

  it('enchaîne trois parties d’affilée dans le même salon (Rejouer, puis Retour au salon)', async () => {
    const { host, bob } = await twoPlayers();
    const answerOf = (s: AnyAck) =>
      s.question.prompt.includes('Australie') ? 'Canberra' : 'Seine';
    const playToPodium = async () => {
      for (let round = 1; round <= 2; round++) {
        const q = await waitGame(bob, (s) => s.phase === 'question' && s.round === round);
        for (const socket of [host.socket, bob]) {
          const res: AnyAck = await socket.emitWithAck('game:answer', { text: answerOf(q) });
          expect(res).toMatchObject({ ok: true, result: 'correct' });
        }
      }
      return waitGame(host.socket, (s) => s.phase === 'podium');
    };

    let started = playToPodium();
    expect(await host.socket.emitWithAck('game:start', {})).toEqual({ ok: true });
    expect((await started).leaderboard).toHaveLength(2);

    // Deuxième partie avec « Rejouer » depuis le podium.
    started = playToPodium();
    expect(await host.socket.emitWithAck('game:restart', {})).toEqual({ ok: true });
    await started;

    // Troisième partie, encore « Rejouer » : le bouton doit marcher à chaque fois.
    started = playToPodium();
    expect(await host.socket.emitWithAck('game:restart', {})).toEqual({ ok: true });
    const third = await started;
    expect(third.leaderboard.every((l: AnyAck) => l.score > 0)).toBe(true);

    // Puis retour au salon et nouvelle partie lancée normalement.
    expect(await host.socket.emitWithAck('game:lobby', {})).toEqual({ ok: true });
    started = playToPodium();
    expect(await host.socket.emitWithAck('game:start', {})).toEqual({ ok: true });
    await started;
  });
});
