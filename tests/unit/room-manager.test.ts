import { describe, expect, it } from 'vitest';
import { Room } from '../../server/rooms/Room.js';
import { RoomManager, type Scheduler } from '../../server/rooms/RoomManager.js';
import type { Avatar } from '../../server/rooms/identity.js';

const avatar: Avatar = { shape: 'rond', color: 'braise' };

/** Horloge manuelle : `advance` déclenche les minuteurs arrivés à échéance. */
function fakeScheduler() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const scheduler: Scheduler = {
    now: () => now,
    setTimeout: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeout: (id) => void timers.delete(id as number),
  };
  const advance = (ms: number) => {
    const target = now + ms;
    for (;;) {
      const due = [...timers.entries()]
        .filter(([, t]) => t.at <= target)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].fn();
    }
    now = target;
  };
  return { scheduler, advance, pending: () => timers.size };
}

describe('Room', () => {
  it("fait du premier arrivé l'hôte", () => {
    const room = new Room('ABCD', 0);
    const a = room.addMember('Alice', avatar, 1);
    room.addMember('Bob', avatar, 2);
    expect(a.ok && room.hostId === a.member.id).toBe(true);
    expect(room.snapshot().players.map((p) => p.isHost)).toEqual([true, false]);
  });

  it('refuse le 17e joueur', () => {
    const room = new Room('ABCD', 0);
    for (let i = 0; i < 16; i++) expect(room.addMember(`J${i}`, avatar, i).ok).toBe(true);
    expect(room.addMember('Trop', avatar, 99)).toEqual({ ok: false, error: 'room_full' });
  });

  it("passe l'hôte au joueur connecté arrivé le plus tôt", () => {
    const room = new Room('ABCD', 0);
    const ids = ['A', 'B', 'C'].map((n, i) => {
      const r = room.addMember(n, avatar, i);
      if (!r.ok) throw new Error();
      return r.member.id;
    });
    const [a, b, c] = ids as [string, string, string];
    room.setConnected(a, true);
    room.setConnected(c, true);
    room.removeMember(a);
    expect(room.hostId).toBe(c);
    room.setConnected(b, true);
    room.removeMember(c);
    expect(room.hostId).toBe(b);
    room.removeMember(b);
    expect(room.hostId).toBeNull();
  });

  it("n'expose jamais les jetons dans l'instantané", () => {
    const room = new Room('ABCD', 0);
    const r = room.addMember('Alice', avatar, 0);
    if (!r.ok) throw new Error();
    expect(JSON.stringify(room.snapshot())).not.toContain(r.member.token);
  });
});

describe('RoomManager', () => {
  it('crée un salon avec une place réservée au créateur', () => {
    const { scheduler } = fakeScheduler();
    const manager = new RoomManager({ scheduler });
    const { room, member } = manager.create('Alice', avatar);
    expect(manager.get(room.code)).toBe(room);
    expect(member.connected).toBe(false);
    const join = manager.join(room.code, 'ignoré', avatar, member.token);
    expect(join.ok && join.member.id === member.id && join.member.connected).toBe(true);
    expect(room.size).toBe(1);
  });

  it('refuse un code inconnu', () => {
    const manager = new RoomManager({ scheduler: fakeScheduler().scheduler });
    expect(manager.join('ZZZZ', 'Bob', avatar)).toEqual({ ok: false, error: 'room_not_found' });
  });

  it('suffixe un pseudo déjà pris', () => {
    const manager = new RoomManager({ scheduler: fakeScheduler().scheduler });
    const { room } = manager.create('Alice', avatar);
    const r = manager.join(room.code, 'alice', avatar);
    expect(r.ok && r.member.nickname).toBe('alice2');
  });

  it('garde la place 60 s après une déconnexion puis la libère', () => {
    const { scheduler, advance } = fakeScheduler();
    const changes: string[] = [];
    const manager = new RoomManager({
      scheduler,
      onRoomChanged: (r, d) => changes.push(d ? 'détruit' : 'modifié'),
    });
    const { room, member } = manager.create('Alice', avatar);
    manager.join(room.code, '', avatar, member.token);
    const bob = manager.join(room.code, 'Bob', avatar);
    if (!bob.ok) throw new Error();

    manager.disconnect(room.code, bob.member.id);
    advance(59_000);
    expect(room.members.has(bob.member.id)).toBe(true);
    const back = manager.join(room.code, 'Bob', avatar, bob.member.token);
    expect(back.ok && back.member.id).toBe(bob.member.id);
    advance(10_000);
    expect(room.members.has(bob.member.id)).toBe(true);

    manager.disconnect(room.code, bob.member.id);
    advance(60_000);
    expect(room.members.has(bob.member.id)).toBe(false);
    expect(changes).toEqual(['modifié']);
  });

  it('détruit un salon vide après 60 s', () => {
    const { scheduler, advance, pending } = fakeScheduler();
    const manager = new RoomManager({ scheduler });
    const { room, member } = manager.create('Alice', avatar);
    manager.join(room.code, '', avatar, member.token);
    manager.leave(room.code, member.id);
    advance(59_999);
    expect(manager.get(room.code)).toBe(room);
    advance(1);
    expect(manager.get(room.code)).toBeUndefined();
    expect(pending()).toBe(0);
  });

  it("détruit un salon dont le créateur n'est jamais venu", () => {
    const { scheduler, advance } = fakeScheduler();
    const manager = new RoomManager({ scheduler });
    const { room } = manager.create('Alice', avatar);
    advance(60_000);
    expect(manager.get(room.code)).toBeUndefined();
  });

  it("annule la destruction si quelqu'un revient", () => {
    const { scheduler, advance } = fakeScheduler();
    const manager = new RoomManager({ scheduler });
    const { room, member } = manager.create('Alice', avatar);
    manager.join(room.code, '', avatar, member.token);
    manager.disconnect(room.code, member.id);
    advance(30_000);
    manager.join(room.code, '', avatar, member.token);
    advance(120_000);
    expect(manager.get(room.code)).toBe(room);
    expect(room.size).toBe(1);
  });
});
