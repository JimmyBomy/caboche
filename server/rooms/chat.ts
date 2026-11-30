import { mentionsAnswer } from '../game/matcher.js';
import { censor } from '../stats/moderation.js';
import type { Avatar } from './identity.js';
import type { Room } from './Room.js';

export const CHAT = {
  maxLength: 200,
  /** Messages gardés par salon, renvoyés à qui arrive ou revient. */
  history: 50,
  /** Au plus `burst` messages sur `windowMs`, et pas deux à moins de `minGapMs`. */
  burst: 5,
  windowMs: 10_000,
  minGapMs: 600,
};

export interface ChatMessage {
  n: number;
  from: string;
  nickname: string;
  avatar: Avatar;
  text: string;
  at: number;
}

export type ChatError = 'muted' | 'chat_empty' | 'chat_too_fast' | 'chat_spoiler';

/** Retire les caractères de contrôle, les inversions de sens d'écriture et les espaces en trop. */
export function cleanChat(raw: string): string {
  return raw
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CHAT.maxLength);
}

/**
 * Publie un message dans le chat du salon après les contrôles : joueur muet, débit,
 * et pendant une question, pas de message qui donne la réponse.
 */
export function postChat(
  room: Room,
  memberId: string,
  raw: string,
  now: number,
): { ok: true; message: ChatMessage } | { ok: false; error: ChatError } {
  const member = room.members.get(memberId);
  if (!member || room.muted.has(memberId)) return { ok: false, error: 'muted' };
  const text = cleanChat(raw);
  if (!text) return { ok: false, error: 'chat_empty' };

  const recent = (room.chatTimes.get(memberId) ?? []).filter((t) => now - t < CHAT.windowMs);
  const last = recent.at(-1);
  if (recent.length >= CHAT.burst || (last !== undefined && now - last < CHAT.minGapMs)) {
    return { ok: false, error: 'chat_too_fast' };
  }

  const game = room.game;
  if (game?.phase === 'question' && game.current && mentionsAnswer(text, game.current)) {
    return { ok: false, error: 'chat_spoiler' };
  }

  recent.push(now);
  room.chatTimes.set(memberId, recent);
  const message: ChatMessage = {
    n: ++room.chatSeq,
    from: member.id,
    nickname: member.nickname,
    avatar: member.avatar,
    text: censor(text),
    at: now,
  };
  room.chat = [...room.chat, message].slice(-CHAT.history);
  return { ok: true, message };
}
