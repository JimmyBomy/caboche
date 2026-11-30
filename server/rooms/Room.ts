import { config } from '../config.js';
import type { Game } from '../game/Game.js';
import { DEFAULT_SETTINGS, type GameSettings } from '../game/settings.js';
import { publicNickname } from '../stats/moderation.js';
import type { ChatMessage } from './chat.js';
import { newPublicId, newSessionToken, uniqueNickname, type Avatar } from './identity.js';

export interface Member {
  id: string;
  token: string;
  nickname: string;
  avatar: Avatar;
  connected: boolean;
  /** Arrivée dans le salon, sert à choisir le prochain hôte. */
  joinedAt: number;
  /** Questions que ce joueur a déjà vues sur son appareil (envoyées à l'arrivée). */
  seen?: ReadonlySet<string>;
}

export interface PublicPlayer {
  id: string;
  nickname: string;
  avatar: Avatar;
  isHost: boolean;
  connected: boolean;
  /** L'hôte lui a coupé le chat. */
  muted: boolean;
}

/** Instantané public du salon : ne contient jamais de jeton. */
export interface RoomSnapshot {
  code: string;
  hostId: string | null;
  maxPlayers: number;
  players: PublicPlayer[];
  settings: GameSettings;
  playing: boolean;
  /** Salon listé sur l'accueil, ouvert à tout le monde. */
  isPublic: boolean;
}

/** Une table ouverte, telle que l'accueil la liste. */
export interface PublicRoomInfo {
  code: string;
  host: { nickname: string; avatar: Avatar } | null;
  players: number;
  maxPlayers: number;
  playing: boolean;
  round: number;
  rounds: number;
  difficulty: GameSettings['difficulty'];
  themes: GameSettings['themes'];
}

export type AddMemberResult = { ok: true; member: Member } | { ok: false; error: 'room_full' };

/**
 * Un salon, sans réseau ni minuteur : il reçoit des actions et expose son état.
 * Les étapes suivantes y brancheront la machine à états de la partie.
 */
export class Room {
  readonly members = new Map<string, Member>();
  hostId: string | null = null;
  settings: GameSettings = { ...DEFAULT_SETTINGS, themes: [] };
  game: Game | null = null;
  /** Toutes les questions déjà jouées dans ce salon, dans l'ordre. */
  playedIds: string[] = [];
  /** Privé par défaut : seul le code ou le lien permet d'entrer. */
  isPublic = false;
  /** Clé de classement de chaque joueur passé par le salon, gardée après son départ. */
  readonly statsKeys = new Map<string, string>();
  /** Jetons et clés d'appareil des joueurs expulsés par l'hôte. */
  readonly banned = new Set<string>();
  /** Derniers messages du chat, du plus ancien au plus récent. */
  chat: ChatMessage[] = [];
  chatSeq = 0;
  /** Heures des derniers messages de chaque joueur, pour limiter le débit. */
  readonly chatTimes = new Map<string, number[]>();
  /** Joueurs à qui l'hôte a coupé le chat. */
  readonly muted = new Set<string>();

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
    this.chatTimes.delete(id);
    if (this.hostId === id) this.hostId = this.pickNextHost();
    return true;
  }

  /** Le joueur connecté arrivé le plus tôt, sinon le plus ancien tout court. */
  private pickNextHost(): string | null {
    const byAge = [...this.members.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    return (byAge.find((m) => m.connected) ?? byAge[0])?.id ?? null;
  }

  connectedIds(): string[] {
    return [...this.members.values()].filter((m) => m.connected).map((m) => m.id);
  }

  /**
   * Combien de fois chaque question a déjà été vue : jouée dans ce salon (compte double)
   * ou vue par un joueur présent sur son appareil.
   */
  seenCounts(): Map<string, number> {
    const counts = new Map<string, number>();
    const add = (id: string, n: number) => counts.set(id, (counts.get(id) ?? 0) + n);
    for (const id of new Set(this.playedIds)) add(id, 2);
    for (const m of this.members.values()) {
      if (!m.connected || !m.seen) continue;
      for (const id of m.seen) add(id, 1);
    }
    return counts;
  }

  rememberGame(ids: string[]): void {
    this.playedIds = [...this.playedIds, ...ids].slice(-5000);
  }

  endGame(): void {
    this.game?.stop();
    this.game = null;
  }

  publicInfo(): PublicRoomInfo {
    const host = this.hostId ? this.members.get(this.hostId) : undefined;
    return {
      code: this.code,
      host: host ? { nickname: publicNickname(host.nickname), avatar: host.avatar } : null,
      players: this.connectedCount,
      maxPlayers: this.maxPlayers,
      playing: this.game !== null && this.game.phase !== 'podium',
      round: this.game ? Math.max(0, this.game.index + 1) : 0,
      rounds: this.game?.questions.length ?? this.settings.rounds,
      difficulty: this.settings.difficulty,
      themes: this.settings.themes,
    };
  }

  snapshot(): RoomSnapshot {
    return {
      code: this.code,
      hostId: this.hostId,
      maxPlayers: this.maxPlayers,
      settings: this.settings,
      playing: this.game !== null,
      isPublic: this.isPublic,
      players: [...this.members.values()]
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((m) => ({
          id: m.id,
          nickname: m.nickname,
          avatar: m.avatar,
          isHost: m.id === this.hostId,
          connected: m.connected,
          muted: this.muted.has(m.id),
        })),
    };
  }
}
