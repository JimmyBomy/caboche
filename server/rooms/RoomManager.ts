import { config } from '../config.js';
import { generateCode, type RandomInt } from './codes.js';
import type { Avatar } from './identity.js';
import { Room, type Member } from './Room.js';

export interface Scheduler {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const realScheduler: Scheduler = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

export type JoinError = 'room_not_found' | 'room_full' | 'kicked';
export type JoinResult = { ok: true; room: Room; member: Member } | { ok: false; error: JoinError };

export interface RoomManagerOptions {
  scheduler?: Scheduler;
  random?: RandomInt;
  disconnectGraceMs?: number;
  emptyRoomTtlMs?: number;
  /** Appelé quand un minuteur modifie un salon (joueur retiré, salon détruit). */
  onRoomChanged?: (room: Room, destroyed: boolean) => void;
}

/** Crée les salons, attribue les codes et nettoie ce qui traîne. Aucun lien avec Socket.IO. */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly memberTimers = new Map<string, unknown>();
  private readonly roomTimers = new Map<string, unknown>();
  readonly scheduler: Scheduler;
  private readonly random: RandomInt | undefined;
  private readonly disconnectGraceMs: number;
  private readonly emptyRoomTtlMs: number;
  private readonly onRoomChanged: (room: Room, destroyed: boolean) => void;

  constructor(options: RoomManagerOptions = {}) {
    this.scheduler = options.scheduler ?? realScheduler;
    this.random = options.random;
    this.disconnectGraceMs = options.disconnectGraceMs ?? config.disconnectGraceMs;
    this.emptyRoomTtlMs = options.emptyRoomTtlMs ?? config.emptyRoomTtlMs;
    this.onRoomChanged = options.onRoomChanged ?? (() => undefined);
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  /** Le créateur reçoit une place réservée ; il la prend en ouvrant la page du salon avec son jeton. */
  create(nickname: string, avatar: Avatar): { room: Room; member: Member } {
    const code = generateCode((c) => this.rooms.has(c), this.random);
    const room = new Room(code, this.scheduler.now());
    this.rooms.set(code, room);
    const result = room.addMember(nickname, avatar, this.scheduler.now());
    if (!result.ok) throw new Error('Salon neuf plein, impossible');
    this.scheduleMemberRemoval(room, result.member.id);
    this.scheduleRoomDestruction(room);
    return { room, member: result.member };
  }

  /** Rejoint un salon. Avec un jeton connu, reprend la place existante au lieu d'en créer une. */
  join(
    code: string,
    nickname: string,
    avatar: Avatar,
    token?: string,
    statsKey?: string,
  ): JoinResult {
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'room_not_found' };
    if ((token && room.banned.has(token)) || (statsKey && room.banned.has(statsKey))) {
      return { ok: false, error: 'kicked' };
    }
    const existing = token ? room.findByToken(token) : undefined;
    if (existing) {
      this.connect(room, existing.id);
      return { ok: true, room, member: existing };
    }
    const result = room.addMember(nickname, avatar, this.scheduler.now());
    if (!result.ok) return result;
    this.connect(room, result.member.id);
    return { ok: true, room, member: result.member };
  }

  /** Connexion perdue : la place reste gardée pendant le délai de grâce. */
  disconnect(code: string, memberId: string): void {
    const room = this.rooms.get(code);
    if (!room?.members.has(memberId)) return;
    room.setConnected(memberId, false);
    this.scheduleMemberRemoval(room, memberId);
    if (room.connectedCount === 0) this.scheduleRoomDestruction(room);
  }

  /** Départ volontaire : la place est libérée tout de suite. */
  leave(code: string, memberId: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    this.cancel(this.memberTimers, memberId);
    room.removeMember(memberId);
    if (room.connectedCount === 0) this.scheduleRoomDestruction(room);
  }

  /** L'hôte sort un joueur : sa place est libérée et il ne peut plus revenir avec ce jeton ni cet appareil. */
  kick(room: Room, memberId: string): boolean {
    const member = room.members.get(memberId);
    if (!member || memberId === room.hostId) return false;
    room.banned.add(member.token);
    const key = room.statsKeys.get(memberId);
    if (key) room.banned.add(key);
    this.leave(room.code, memberId);
    return true;
  }

  /** Tables ouvertes où il reste de la place, les salons qui attendent du monde d'abord. */
  publicRooms(limit = 30) {
    return [...this.rooms.values()]
      .filter((r) => r.isPublic && r.connectedCount > 0 && r.connectedCount < r.maxPlayers)
      .map((r) => r.publicInfo())
      .sort((a, b) => Number(a.playing) - Number(b.playing) || b.players - a.players)
      .slice(0, limit);
  }

  destroyAll(): void {
    for (const handle of [...this.memberTimers.values(), ...this.roomTimers.values()]) {
      this.scheduler.clearTimeout(handle);
    }
    this.memberTimers.clear();
    this.roomTimers.clear();
    for (const room of this.rooms.values()) room.endGame();
    this.rooms.clear();
  }

  private connect(room: Room, memberId: string): void {
    this.cancel(this.memberTimers, memberId);
    this.cancel(this.roomTimers, room.code);
    room.setConnected(memberId, true);
  }

  private scheduleMemberRemoval(room: Room, memberId: string): void {
    this.cancel(this.memberTimers, memberId);
    const handle = this.scheduler.setTimeout(() => {
      this.memberTimers.delete(memberId);
      if (!room.removeMember(memberId)) return;
      this.onRoomChanged(room, false);
      if (room.connectedCount === 0) this.scheduleRoomDestruction(room);
    }, this.disconnectGraceMs);
    this.memberTimers.set(memberId, handle);
  }

  private scheduleRoomDestruction(room: Room): void {
    if (this.roomTimers.has(room.code)) return;
    const handle = this.scheduler.setTimeout(() => {
      this.roomTimers.delete(room.code);
      if (room.connectedCount > 0) return;
      for (const id of room.members.keys()) this.cancel(this.memberTimers, id);
      room.endGame();
      this.rooms.delete(room.code);
      this.onRoomChanged(room, true);
    }, this.emptyRoomTtlMs);
    this.roomTimers.set(room.code, handle);
  }

  private cancel(timers: Map<string, unknown>, key: string): void {
    const handle = timers.get(key);
    if (handle === undefined) return;
    this.scheduler.clearTimeout(handle);
    timers.delete(key);
  }
}
