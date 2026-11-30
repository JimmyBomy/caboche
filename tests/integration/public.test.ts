import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import { TIMINGS } from '../../server/game/Game.js';
import type { EclairQuestion } from '../../server/questions/schema.js';
import {
  avatar,
  createAndEnter,
  nextEvent,
  startServer,
  waitForState,
  type AnyAck,
  type TestServer,
} from './helpers.js';

const questions: EclairQuestion[] = [
  {
    id: 'test-001',
    mode: 'eclair',
    theme: 'geographie',
    difficulty: 1,
    prompt: 'Quelle est la capitale de l’Australie ?',
    answers: ['Canberra'],
    source: 'https://fr.wikipedia.org/wiki/Canberra',
    lang: 'fr',
  },
];

const saved = { ...TIMINGS };
let t: TestServer;
let dir: string;
beforeEach(async () => {
  Object.assign(TIMINGS, { countdownMs: 40, revealMs: 40, intermissionMs: 40, minTryGapMs: 0 });
  dir = mkdtempSync(join(tmpdir(), 'caboche-pub-'));
  t = await startServer({ questions, dataDir: dir });
});
afterEach(async () => {
  Object.assign(TIMINGS, saved);
  await t.close();
  rmSync(dir, { recursive: true, force: true });
});

const getJson = async (path: string) => (await fetch(t.url + path)).json() as Promise<AnyAck>;
const ALICE = 'AliceAliceAliceAlice01';
const BOB = 'BobBobBobBobBobBobBo01';

async function enter(code: string, nickname: string, player?: string) {
  const socket = await t.client();
  const ack: AnyAck = await socket.emitWithAck('room:join', {
    code,
    nickname,
    avatar,
    ...(player ? { player } : {}),
  });
  return { socket, ack };
}

describe('tables ouvertes', () => {
  it('un salon est privé par défaut et seul l’hôte peut l’ouvrir', async () => {
    const host = await createAndEnter(t, 'Alice');
    expect(host.joined.snapshot.isPublic).toBe(false);
    expect((await getJson('/api/rooms')).rooms).toEqual([]);

    const bob = await enter(host.code, 'Bob');
    expect(await bob.socket.emitWithAck('room:visibility', { isPublic: true })).toEqual({
      ok: false,
      error: 'not_host',
    });

    const opened = waitForState(bob.socket, (s) => s.isPublic === true);
    expect(await host.socket.emitWithAck('room:visibility', { isPublic: true })).toEqual({
      ok: true,
    });
    await opened;
    const { rooms } = await getJson('/api/rooms');
    expect(rooms).toHaveLength(1);
    expect(rooms[0]).toMatchObject({
      code: host.code,
      host: { nickname: 'Alice' },
      players: 2,
      maxPlayers: 16,
      playing: false,
    });
    // Aucun jeton ni identifiant de joueur dans la liste publique.
    expect(JSON.stringify(rooms)).not.toContain(host.token);

    await host.socket.emitWithAck('room:visibility', { isPublic: false });
    expect((await getJson('/api/rooms')).rooms).toEqual([]);
  });

  it('masque un pseudo d’hôte insultant dans la liste', async () => {
    const host = await createAndEnter(t, 'Connard');
    await host.socket.emitWithAck('room:visibility', { isPublic: true });
    const { rooms } = await getJson('/api/rooms');
    expect(rooms[0].host.nickname).toBe('Pseudo masqué');
  });

  it('l’hôte peut sortir un joueur, qui ne peut plus revenir', async () => {
    const host = await createAndEnter(t, 'Alice');
    const bob = await enter(host.code, 'Bob', BOB);
    const kicked = nextEvent(bob.socket, 'room:kicked');
    expect(await bob.socket.emitWithAck('room:kick', { id: host.joined.you })).toEqual({
      ok: false,
      error: 'not_host',
    });
    const gone = waitForState(host.socket, (s) => s.players.length === 1);
    expect(await host.socket.emitWithAck('room:kick', { id: bob.ack.you })).toEqual({ ok: true });
    await kicked;
    await gone;
    // Ni avec son jeton, ni sans, depuis le même appareil.
    const again = await enter(host.code, 'Bobby', BOB);
    expect(again.ack).toEqual({ ok: false, error: 'kicked' });
    const back: AnyAck = await again.socket.emitWithAck('room:join', {
      code: host.code,
      nickname: 'Bob',
      avatar,
      token: bob.ack.token,
    });
    expect(back).toEqual({ ok: false, error: 'kicked' });
  });
});

function waitPodium(socket: Socket) {
  return new Promise<void>((resolve) => {
    const listener = (s: AnyAck) => {
      if (s.phase !== 'podium') return;
      socket.off('game:state', listener);
      resolve();
    };
    socket.on('game:state', listener);
  });
}

describe('classement global', () => {
  it('compte une partie terminée à deux appareils', async () => {
    const creator = await t.client();
    const created: AnyAck = await creator.emitWithAck('room:create', { nickname: 'Alice', avatar });
    await creator.emitWithAck('room:join', {
      code: created.code,
      nickname: 'Alice',
      avatar,
      token: created.token,
      player: ALICE,
    });
    const bob = await enter(created.code, 'Bob', BOB);

    const question = new Promise<void>((resolve) => {
      const l = (s: AnyAck) => {
        if (s.phase !== 'question') return;
        bob.socket.off('game:state', l);
        resolve();
      };
      bob.socket.on('game:state', l);
    });
    const podium = waitPodium(bob.socket);
    await creator.emitWithAck('game:settings', {
      rounds: 5,
      timeSec: 10,
      difficulty: 'melange',
      themes: [],
    });
    expect(await creator.emitWithAck('game:start', {})).toEqual({ ok: true });
    await question;
    expect(await bob.socket.emitWithAck('game:answer', { text: 'Canberra' })).toMatchObject({
      result: 'correct',
    });
    await creator.emitWithAck('game:answer', { text: 'Sydney' });
    await creator.emitWithAck('game:answer', { text: 'Canberra' });
    await podium;

    const board = await getJson('/api/classement?par=victoires');
    expect(board.by).toBe('victoires');
    expect(board.totals).toMatchObject({ games: 1, players: 2 });
    expect(board.lines.map((l: AnyAck) => l.nickname)).toEqual(['Bob']);
    expect(JSON.stringify(board)).not.toContain(BOB);

    const me = await (
      await fetch(`${t.url}/api/classement/moi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player: ALICE }),
      })
    ).json();
    expect(me.me).toMatchObject({ nickname: 'Alice', games: 1, wins: 0, correct: 1, played: 1 });
    expect(me.me.ranks).toMatchObject({ parties: 1, victoires: null });

    // Une catégorie inconnue retombe sur les victoires.
    expect((await getJson('/api/classement?par=nimporte')).by).toBe('victoires');
  });

  it('sert la page du classement', async () => {
    const res = await fetch(`${t.url}/classement`);
    expect(res.status).toBe(200);
  });
});
