import type { Server, Socket } from 'socket.io';
import type { RoomManager } from '../rooms/RoomManager.js';
import type { Room } from '../rooms/Room.js';
import { randomInt } from 'node:crypto';
import { Game, drawQuestions } from '../game/Game.js';
import { HORS_TIRAGE_GENERAL, type EclairQuestion } from '../questions/schema.js';
import { AttemptLimiter, clientIp } from './rateLimit.js';
import { postChat } from '../rooms/chat.js';
import { cleanNickname, validateNickname } from '../rooms/identity.js';
import type { SeenStore } from '../rooms/seenStore.js';
import { statsKey, type FinishedLine, type StatsStore } from '../stats/store.js';
import {
  clientEvents,
  type Ack,
  type ClientEventName,
  type ClientPayload,
  type ErrorCode,
} from './events.js';

interface SocketData {
  code?: string;
  memberId?: string;
}

type GameSocket = Socket<
  Record<string, never>,
  Record<string, never>,
  Record<string, never>,
  SocketData
>;

/** Canal Socket.IO d'un salon. */
export const channel = (code: string) => `room:${code}`;

export function broadcastRoom(io: Server, room: Room): void {
  io.to(channel(room.code)).emit('room:state', room.snapshot());
  if (room.game) {
    room.game.rosterChanged();
    broadcastGame(io, room);
  }
}

export function broadcastGame(io: Server, room: Room): void {
  if (room.game) io.to(channel(room.code)).emit('game:state', room.game.publicState());
}

/** Nombre de questions par thème, pour l'écran des réglages. */
export function catalog(bank: EclairQuestion[]) {
  const themes: Record<string, number> = {};
  for (const q of bank) themes[q.theme] = (themes[q.theme] ?? 0) + 1;
  const total = bank.filter((q) => !HORS_TIRAGE_GENERAL.has(q.theme)).length;
  return { total, themes };
}

function startGame(
  io: Server,
  room: Room,
  bank: EclairQuestion[],
  manager: RoomManager,
  stats: StatsStore | null,
  memory: SeenStore | null,
): boolean {
  const seed = randomInt(2 ** 31);
  const questions = drawQuestions(bank, room.settings, room.seenCounts(), seed);
  if (questions.length === 0) return false;
  room.endGame();
  room.rememberGame(questions.map((q) => q.id));
  memory?.add(
    [...room.members.values()].filter((m) => m.connected).map((m) => m.nickname),
    questions.map((q) => q.id),
  );
  const game = new Game({
    questions,
    settings: room.settings,
    seed,
    scheduler: manager.scheduler,
    roster: {
      connectedIds: () => room.connectedIds(),
      profile: (id) => room.members.get(id),
    },
    onChange: () => broadcastGame(io, room),
    onFinish: (summary) => {
      if (!stats) return;
      const lines: FinishedLine[] = [];
      for (const line of summary.lines) {
        const key = room.statsKeys.get(line.id);
        if (key) lines.push({ ...line, key });
      }
      stats.record({ durationMs: summary.durationMs, lines });
    },
  });
  room.game = game;
  io.to(channel(room.code)).emit('room:state', room.snapshot());
  game.start();
  return true;
}

/**
 * Valide un événement entrant avec son schéma Zod puis appelle le gestionnaire.
 * Un message invalide est rejeté sans effet ; l'accusé de réception le signale si le client en a fourni un.
 */
function on<E extends ClientEventName>(
  socket: GameSocket,
  event: E,
  handler: (payload: ClientPayload<E>, ack: Ack<Record<string, unknown>>) => void,
): void {
  (socket as Socket).on(event as string, (raw: unknown, maybeAck?: unknown) => {
    const ack: Ack<Record<string, unknown>> =
      typeof maybeAck === 'function' ? (maybeAck as Ack<Record<string, unknown>>) : () => undefined;
    const parsed = clientEvents[event].safeParse(raw ?? {});
    if (!parsed.success) {
      ack({ ok: false, error: 'invalid_payload' });
      return;
    }
    handler(parsed.data as ClientPayload<E>, ack);
  });
}

function checkNickname(raw: string): { nickname: string } | { error: ErrorCode } {
  const nickname = cleanNickname(raw);
  const error = validateNickname(nickname);
  return error ? { error } : { nickname };
}

/** Échecs de code de salon tolérés par adresse : 10 par minute, puis la connexion est freinée. */
const FAILED_JOINS_PER_MINUTE = 10;

export function registerHandlers(
  io: Server,
  manager: RoomManager,
  bank: EclairQuestion[],
  stats: StatsStore | null = null,
  memory: SeenStore | null = null,
): void {
  const failedJoins = new AttemptLimiter(FAILED_JOINS_PER_MINUTE, 60_000);
  const sweeper = setInterval(() => failedJoins.sweep(), 5 * 60_000);
  sweeper.unref();

  io.on('connection', (rawSocket) => {
    const socket = rawSocket as GameSocket;
    const ip = clientIp(rawSocket.request, rawSocket.handshake.address);

    on(socket, 'room:create', (payload, ack) => {
      const check = checkNickname(payload.nickname);
      if ('error' in check) return ack({ ok: false, error: check.error });
      const { room, member } = manager.create(check.nickname, payload.avatar);
      ack({ ok: true, code: room.code, token: member.token });
    });

    on(socket, 'room:join', (payload, ack) => {
      if (socket.data.code) return ack({ ok: false, error: 'already_in_room' });
      if (failedJoins.blocked(ip)) return ack({ ok: false, error: 'too_many_attempts' });
      const check = checkNickname(payload.nickname);
      // Un joueur qui revient avec son jeton garde son pseudo : inutile de le revalider.
      const resuming =
        payload.token !== undefined && manager.get(payload.code)?.findByToken(payload.token);
      if (!resuming && 'error' in check) return ack({ ok: false, error: check.error });
      const nickname = 'nickname' in check ? check.nickname : '';
      const key = payload.player ? statsKey(payload.player) : undefined;
      const result = manager.join(payload.code, nickname, payload.avatar, payload.token, key);
      if (!result.ok) {
        // Seul un code qui n'existe pas compte : un salon plein ou un joueur expulsé ne se devine pas.
        if (result.error === 'room_not_found') failedJoins.hit(ip);
        return ack({ ok: false, error: result.error });
      }
      // Vues sur cet appareil, plus celles que le serveur a gardées pour ce pseudo.
      const remembered = memory?.get(result.member.nickname) ?? [];
      if (payload.seen || remembered.length) {
        result.member.seen = new Set([...(payload.seen ?? []), ...remembered]);
      }
      if (key) result.room.statsKeys.set(result.member.id, key);
      socket.data.code = result.room.code;
      socket.data.memberId = result.member.id;
      void socket.join(channel(result.room.code));
      ack({
        ok: true,
        you: result.member.id,
        token: result.member.token,
        snapshot: result.room.snapshot(),
        catalog: catalog(bank),
        game: result.room.game?.publicState() ?? null,
        me: result.room.game?.privateState(result.member.id) ?? null,
        chat: result.room.chat,
      });
      result.room.game?.ensurePlayer(result.member.id);
      broadcastRoom(io, result.room);
    });

    on(socket, 'room:leave', (_payload, ack) => {
      const { code, memberId } = socket.data;
      if (!code || !memberId) return ack({ ok: false, error: 'not_in_room' });
      manager.leave(code, memberId);
      void socket.leave(channel(code));
      socket.data = {};
      ack({ ok: true });
      const room = manager.get(code);
      if (room) broadcastRoom(io, room);
    });

    /** Salon du socket, et si l'on exige l'hôte, vérifie qu'il l'est. */
    const context = (hostOnly: boolean) => {
      const { code, memberId } = socket.data;
      const room = code ? manager.get(code) : undefined;
      if (!room || !memberId || !room.members.has(memberId))
        return { ok: false as const, error: 'not_in_room' as const };
      if (hostOnly && room.hostId !== memberId)
        return { ok: false as const, error: 'not_host' as const };
      return { ok: true as const, room, memberId };
    };

    on(socket, 'room:sync', (_payload, ack) => {
      const ctx = context(false);
      if (!ctx.ok) return ack({ ok: false, error: ctx.error });
      ack({
        ok: true,
        snapshot: ctx.room.snapshot(),
        game: ctx.room.game?.publicState() ?? null,
        me: ctx.room.game?.privateState(ctx.memberId) ?? null,
        chat: ctx.room.chat,
      });
    });

    on(socket, 'game:settings', (payload, ack) => {
      const ctx = context(true);
      if (!ctx.ok) return ack({ ok: false, error: ctx.error });
      if (ctx.room.game && ctx.room.game.phase !== 'podium') {
        return ack({ ok: false, error: 'game_running' });
      }
      ctx.room.settings = payload;
      ack({ ok: true });
      io.to(channel(ctx.room.code)).emit('room:state', ctx.room.snapshot());
    });

    on(socket, 'room:visibility', (payload, ack) => {
      const ctx = context(true);
      if (!ctx.ok) return ack({ ok: false, error: ctx.error });
      ctx.room.isPublic = payload.isPublic;
      ack({ ok: true });
      io.to(channel(ctx.room.code)).emit('room:state', ctx.room.snapshot());
    });

    on(socket, 'room:kick', (payload, ack) => {
      const ctx = context(true);
      if (!ctx.ok) return ack({ ok: false, error: ctx.error });
      if (!manager.kick(ctx.room, payload.id)) return ack({ ok: false, error: 'not_found' });
      ack({ ok: true });
      for (const other of io.sockets.sockets.values()) {
        const data = other.data as SocketData;
        if (data.code !== ctx.room.code || data.memberId !== payload.id) continue;
        other.emit('room:kicked');
        void other.leave(channel(ctx.room.code));
        delete data.code;
        delete data.memberId;
      }
      broadcastRoom(io, ctx.room);
    });

    on(socket, 'room:mute', (payload, ack) => {
      const ctx = context(true);
      if (!ctx.ok) return ack({ ok: false, error: ctx.error });
      if (!ctx.room.members.has(payload.id) || payload.id === ctx.memberId)
        return ack({ ok: false, error: 'not_found' });
      if (payload.muted) ctx.room.muted.add(payload.id);
      else ctx.room.muted.delete(payload.id);
      ack({ ok: true });
      io.to(channel(ctx.room.code)).emit('room:state', ctx.room.snapshot());
    });

    on(socket, 'chat:send', (payload, ack) => {
      const ctx = context(false);
      if (!ctx.ok) return ack({ ok: false, error: ctx.error });
      const result = postChat(ctx.room, ctx.memberId, payload.text, manager.scheduler.now());
      if (!result.ok) return ack({ ok: false, error: result.error });
      ack({ ok: true });
      io.to(channel(ctx.room.code)).emit('chat:message', result.message);
    });

    on(socket, 'game:start', (_payload, ack) => {
      const ctx = context(true);
      if (!ctx.ok) return ack({ ok: false, error: ctx.error });
      if (ctx.room.game && ctx.room.game.phase !== 'podium') {
        return ack({ ok: false, error: 'game_running' });
      }
      if (!startGame(io, ctx.room, bank, manager, stats, memory))
        return ack({ ok: false, error: 'no_questions' });
      ack({ ok: true });
    });

    on(socket, 'game:restart', (_payload, ack) => {
      const ctx = context(true);
      if (!ctx.ok) return ack({ ok: false, error: ctx.error });
      if (ctx.room.game?.phase !== 'podium') return ack({ ok: false, error: 'not_now' });
      if (!startGame(io, ctx.room, bank, manager, stats, memory))
        return ack({ ok: false, error: 'no_questions' });
      ack({ ok: true });
    });

    on(socket, 'game:lobby', (_payload, ack) => {
      const ctx = context(true);
      if (!ctx.ok) return ack({ ok: false, error: ctx.error });
      if (!ctx.room.game) return ack({ ok: false, error: 'no_game' });
      ctx.room.endGame();
      ack({ ok: true });
      io.to(channel(ctx.room.code)).emit('room:state', ctx.room.snapshot());
    });

    on(socket, 'game:answer', (payload, ack) => {
      const ctx = context(false);
      if (!ctx.ok) return ack({ ok: false, error: ctx.error });
      if (!ctx.room.game) return ack({ ok: false, error: 'no_game' });
      const result = ctx.room.game.answer(ctx.memberId, payload.text);
      if (!result.ok) return ack({ ok: false, error: result.error });
      ack(result);
    });

    socket.on('disconnect', () => {
      const { code, memberId } = socket.data;
      if (!code || !memberId) return;
      // Un joueur revenu sur une nouvelle connexion avant que l'ancienne soit déclarée morte :
      // la coupure tardive de l'ancienne ne doit pas le faire passer pour absent, ni le
      // retirer du salon une minute plus tard alors qu'il joue.
      for (const other of io.sockets.sockets.values()) {
        const data = other.data as SocketData;
        if (other !== rawSocket && data.code === code && data.memberId === memberId) return;
      }
      manager.disconnect(code, memberId);
      const room = manager.get(code);
      if (room) broadcastRoom(io, room);
    });
  });
}
