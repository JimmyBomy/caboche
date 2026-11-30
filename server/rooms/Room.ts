import { config } from '../config.js';
import { newPublicId, newSessionToken, uniqueNickname, type Avatar } from './identity.js';

export interface Member {
  id: string;
  token: string;
  nickname: string;
  avatar: Avatar;
  connected: boolean;
  /** Arrivée dans le salon, sert à choisir le prochain hôte. */
  joinedAt: number;
}

export interface PublicPlayer {
  id: string;
  nickname: string;
  avatar: Avatar;
  isHost: boolean;
  connected: boolean;
}

/** Instantané public du salon : ne contient jamais de jeton. */
export interface RoomSnapshot {
  code: string;
  hostId: string | null;
  maxPlayers: number;
  players: PublicPlayer[];
}

export type AddMemberResult = { ok: true; member: Member } | { ok: false; error: 'room_full' };

/**
 * Un salon, sans réseau ni minuteur : il reçoit des actions et expose son état.
 * Les étapes suivantes y brancheront la machine à états de la partie.
 */
export class Room {
  readonly members = new Map<string, Member>();
  hostId: string | null = null;

  constructor(
    readonly code: string,
    readonly createdAt: number,
    readonly maxPlayers: number = config.maxPlayers,
  ) {}

  get size(): number {
    return this.members.size;
  }

  get connectedCount(): number {
    let n = 0;
    for (const m of this.members.values()) if (m.connected) n++;
    return n;
  }

  addMember(nickname: string, avatar: Avatar, now: number): AddMemberResult {
    if (this.members.size >= this.maxPlayers) return { ok: false, error: 'room_full' };
    const taken = [...this.members.values()].map((m) => m.nickname);
    const member: Member = {
      id: newPublicId(),
      token: newSessionToken(),
      nickname: uniqueNickname(nickname, taken),
      avatar,
      connected: false,
      joinedAt: now,
    };
    this.members.set(member.id, member);
    if (this.hostId === null) this.hostId = member.id;
    return { ok: true, member };
  }

  findByToken(token: string): Member | undefined {
    for (const m of this.members.values()) if (m.token === token) return m;
    return undefined;
  }

  setConnected(id: string, connected: boolean): void {
    const member = this.members.get(id);
    if (member) member.connected = connected;
  }

  removeMember(id: string): boolean {
    if (!this.members.delete(id)) return false;
    if (this.hostId === id) this.hostId = this.pickNextHost();
    return true;
  }

  /** Le joueur connecté arrivé le plus tôt, sinon le plus ancien tout court. */
  private pickNextHost(): string | null {
    const byAge = [...this.members.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    return (byAge.find((m) => m.connected) ?? byAge[0])?.id ?? null;
  }

  snapshot(): RoomSnapshot {
    return {
      code: this.code,
      hostId: this.hostId,
      maxPlayers: this.maxPlayers,
      players: [...this.members.values()]
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((m) => ({
          id: m.id,
          nickname: m.nickname,
          avatar: m.avatar,
          isHost: m.id === this.hostId,
          connected: m.connected,
        })),
    };
  }
}
