import type { Server, Socket } from 'socket.io';
import type { RoomManager } from '../rooms/RoomManager.js';
import type { Room } from '../rooms/Room.js';
import { cleanNickname, validateNickname } from '../rooms/identity.js';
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

export function registerHandlers(io: Server, manager: RoomManager): void {
  io.on('connection', (rawSocket) => {
    const socket = rawSocket as GameSocket;

    on(socket, 'room:create', (payload, ack) => {
      const check = checkNickname(payload.nickname);
      if ('error' in check) return ack({ ok: false, error: check.error });
      const { room, member } = manager.create(check.nickname, payload.avatar);
      ack({ ok: true, code: room.code, token: member.token });
    });

    on(socket, 'room:join', (payload, ack) => {
      if (socket.data.code) return ack({ ok: false, error: 'already_in_room' });
      const check = checkNickname(payload.nickname);
      // Un joueur qui revient avec son jeton garde son pseudo : inutile de le revalider.
      const resuming =
        payload.token !== undefined && manager.get(payload.code)?.findByToken(payload.token);
      if (!resuming && 'error' in check) return ack({ ok: false, error: check.error });
      const nickname = 'nickname' in check ? check.nickname : '';
      const result = manager.join(payload.code, nickname, payload.avatar, payload.token);
      if (!result.ok) return ack({ ok: false, error: result.error });
      socket.data.code = result.room.code;
      socket.data.memberId = result.member.id;
      void socket.join(channel(result.room.code));
      ack({
        ok: true,
        you: result.member.id,
        token: result.member.token,
        snapshot: result.room.snapshot(),
      });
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

    socket.on('disconnect', () => {
      const { code, memberId } = socket.data;
      if (!code || !memberId) return;
      manager.disconnect(code, memberId);
      const room = manager.get(code);
      if (room) broadcastRoom(io, room);
    });
  });
}
