import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  avatar,
  createAndEnter,
  nextEvent,
  startServer,
  waitForState,
  type AnyAck,
  type TestServer,
} from './helpers.js';

let t: TestServer;
beforeEach(async () => {
  t = await startServer();
});
afterEach(async () => {
  await t.close();
});

describe('salons en direct', () => {
  it('crée un salon et y entre comme hôte', async () => {
    const { code, joined } = await createAndEnter(t, 'Alice');
    expect(code).toMatch(/^[A-HJKMNP-Z]{6}$/);
    expect(joined.ok).toBe(true);
    expect(joined.snapshot.players).toHaveLength(1);
    expect(joined.snapshot.players[0]).toMatchObject({
      nickname: 'Alice',
      isHost: true,
      connected: true,
    });
    expect(joined.snapshot.hostId).toBe(joined.you);
  });

  it('3 potes rejoignent et tout le monde voit la liste à jour', async () => {
    const host = await createAndEnter(t, 'Alice');
    const names = ['Bob', 'Chloé', 'Dédé'];
    for (const [i, nickname] of names.entries()) {
      const update = nextEvent(host.socket, 'room:state');
      const friend = await t.client();
      const res: AnyAck = await friend.emitWithAck('room:join', {
        code: host.code.toLowerCase(),
        nickname,
        avatar,
      });
      expect(res.ok).toBe(true);
      const state = await update;
      expect(state.players.map((p: AnyAck) => p.nickname)).toEqual([
        'Alice',
        ...names.slice(0, i + 1),
      ]);
    }
  });

  it('le pion composé (yeux, bouche, accessoire) est transmis aux autres', async () => {
    const host = await createAndEnter(t, 'Alice');
    const update = nextEvent(host.socket, 'room:state');
    const bob = await t.client();
    const look = { shape: 'etoile', color: 'prune', eyes: 'clin', mouth: 'langue', extra: 'beret' };
    const res: AnyAck = await bob.emitWithAck('room:join', {
      code: host.code,
      nickname: 'Bob',
      avatar: look,
    });
    expect(res.ok).toBe(true);
    const state = await update;
    expect(state.players.find((p: AnyAck) => p.nickname === 'Bob').avatar).toEqual(look);
  });

  it('un départ volontaire est vu par les autres', async () => {
    const host = await createAndEnter(t, 'Alice');
    const bob = await t.client();
    await bob.emitWithAck('room:join', { code: host.code, nickname: 'Bob', avatar });
    const update = waitForState(host.socket, (s) => s.players.length === 1);
    expect(await bob.emitWithAck('room:leave', {})).toEqual({ ok: true });
    const state = await update;
    expect(state.players.map((p: AnyAck) => p.nickname)).toEqual(['Alice']);
  });

  it('une déconnexion grise le joueur sans le retirer, et il revient avec son jeton', async () => {
    const host = await createAndEnter(t, 'Alice');
    const bob = await t.client();
    const first: AnyAck = await bob.emitWithAck('room:join', {
      code: host.code,
      nickname: 'Bob',
      avatar,
    });

    const away = waitForState(host.socket, (s) => s.players[1]?.connected === false);
    bob.disconnect();
    const awayState = await away;
    expect(awayState.players[1]).toMatchObject({ nickname: 'Bob', connected: false });

    const back = waitForState(host.socket, (s) => s.players[1]?.connected === true);
    const bob2 = await t.client();
    const again: AnyAck = await bob2.emitWithAck('room:join', {
      code: host.code,
      nickname: 'Bob',
      avatar,
      token: first.token,
    });
    expect(again.you).toBe(first.you);
    expect((await back).players[1]).toMatchObject({ nickname: 'Bob', connected: true });
  });

  it("la coupure tardive d'une vieille connexion ne fait pas passer pour absent un joueur revenu", async () => {
    const host = await createAndEnter(t, 'Alice');
    const bob = await t.client();
    const first: AnyAck = await bob.emitWithAck('room:join', {
      code: host.code,
      nickname: 'Bob',
      avatar,
    });
    // Bob revient sur une connexion neuve alors que l'ancienne n'est pas encore tombée.
    const bob2 = await t.client();
    const again: AnyAck = await bob2.emitWithAck('room:join', {
      code: host.code,
      nickname: 'Bob',
      avatar,
      token: first.token,
    });
    expect(again.you).toBe(first.you);
    const states: AnyAck[] = [];
    host.socket.on('room:state', (s: AnyAck) => states.push(s));
    bob.disconnect();
    await new Promise((r) => setTimeout(r, 300));
    expect(states.some((s) => s.players[1]?.connected === false)).toBe(false);
    const sync: AnyAck = await bob2.emitWithAck('room:sync', {});
    expect(sync.ok).toBe(true);
    expect(sync.snapshot.players[1]).toMatchObject({ nickname: 'Bob', connected: true });
  });

  it("room:sync renvoie l'état complet, et refuse hors d'un salon", async () => {
    const host = await createAndEnter(t, 'Alice');
    const sync: AnyAck = await host.socket.emitWithAck('room:sync', {});
    expect(sync).toMatchObject({ ok: true, game: null, me: null, chat: [] });
    expect(sync.snapshot.hostId).toBe(host.joined.you);
    const stranger = await t.client();
    expect(await stranger.emitWithAck('room:sync', {})).toEqual({
      ok: false,
      error: 'not_in_room',
    });
  });

  it("l'hôte qui quitte passe la main", async () => {
    const host = await createAndEnter(t, 'Alice');
    const bob = await t.client();
    const joined: AnyAck = await bob.emitWithAck('room:join', {
      code: host.code,
      nickname: 'Bob',
      avatar,
    });
    const update = waitForState(bob, (s) => s.players.length === 1);
    await host.socket.emitWithAck('room:leave', {});
    expect((await update).hostId).toBe(joined.you);
  });

  it('pseudo identique : suffixe automatique', async () => {
    const host = await createAndEnter(t, 'Alice');
    const other = await t.client();
    const res: AnyAck = await other.emitWithAck('room:join', {
      code: host.code,
      nickname: 'alice',
      avatar,
    });
    expect(res.snapshot.players[1].nickname).toBe('alice2');
  });

  it('refuse un code inconnu, un pseudo invalide, un salon plein', async () => {
    const c = await t.client();
    expect(await c.emitWithAck('room:join', { code: 'ZZZZ', nickname: 'Bob', avatar })).toEqual({
      ok: false,
      error: 'room_not_found',
    });
    const host = await createAndEnter(t, 'Alice');
    expect(await c.emitWithAck('room:join', { code: host.code, nickname: 'B', avatar })).toEqual({
      ok: false,
      error: 'nickname_length',
    });
    expect(
      await c.emitWithAck('room:join', { code: host.code, nickname: 'Bob 😎', avatar }),
    ).toEqual({
      ok: false,
      error: 'nickname_chars',
    });
    for (let i = 2; i <= 16; i++) {
      const p = await t.client();
      expect(
        (await p.emitWithAck('room:join', { code: host.code, nickname: `Joueur${i}`, avatar })).ok,
      ).toBe(true);
    }
    expect(
      await c.emitWithAck('room:join', { code: host.code, nickname: 'Retard', avatar }),
    ).toEqual({
      ok: false,
      error: 'room_full',
    });
  });

  it('rejette les messages malformés', async () => {
    const c = await t.client();
    const bad = [
      undefined,
      'texte',
      { nickname: 'Bob' },
      { nickname: 'Bob', avatar: { shape: 'hexagone', color: 'braise' } },
      { nickname: 'Bob', avatar: { ...avatar, eyes: 'laser' } },
      { nickname: 'Bob', avatar: { ...avatar, extra: 'https://exemple.fr/photo.jpg' } },
      { nickname: 'Bob', avatar, extra: true },
      { nickname: 42, avatar },
    ];
    for (const payload of bad) {
      expect(await c.emitWithAck('room:create', payload)).toEqual({
        ok: false,
        error: 'invalid_payload',
      });
    }
    expect(await c.emitWithAck('room:join', { code: 'AB1D', nickname: 'Bob', avatar })).toEqual({
      ok: false,
      error: 'invalid_payload',
    });
    expect(t.server.manager.roomCount).toBe(0);
  });

  it("ne diffuse jamais le jeton d'un joueur aux autres", async () => {
    const host = await createAndEnter(t, 'Alice');
    const seen: string[] = [];
    host.socket.onAny((_event, data) => seen.push(JSON.stringify(data)));
    const bob = await t.client();
    const res: AnyAck = await bob.emitWithAck('room:join', {
      code: host.code,
      nickname: 'Bob',
      avatar,
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(seen.length).toBeGreaterThan(0);
    for (const packet of seen) expect(packet).not.toContain(res.token);
  });

  it('coupe un paquet trop gros (> 160 Ko)', async () => {
    const c = await t.client();
    const closed = nextEvent(c, 'disconnect');
    c.emit('room:create', { nickname: 'x'.repeat(200_000), avatar });
    expect(await closed).toBeTruthy();
  });
});

describe('HTTP', () => {
  it('sert la page salon sur /s/ABCD avec les en têtes de sécurité', async () => {
    const res = await fetch(`${t.url}/s/ABCD`);
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/\/js\/room(-\w+)?\.js/);
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('permissions-policy')).toContain('camera=()');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('indique si un salon existe', async () => {
    const host = await createAndEnter(t, 'Alice');
    expect((await fetch(`${t.url}/api/rooms/${host.code}`)).status).toBe(200);
    expect((await fetch(`${t.url}/api/rooms/ZZZZ`)).status).toBe(404);
  });

  it('refuse un code mal formé dans le lien', async () => {
    expect((await fetch(`${t.url}/s/AI00`)).status).toBe(404);
  });
});
