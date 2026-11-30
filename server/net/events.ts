import { z } from 'zod';
import { AVATAR_COLORS, AVATAR_SHAPES } from '../rooms/identity.js';
import { CODE_PATTERN } from '../rooms/codes.js';

/**
 * Schémas de tous les événements client vers serveur.
 * Le pseudo est seulement borné ici ; ses règles fines sont dans `identity.ts`
 * pour renvoyer un message d'erreur précis.
 */
export const avatarSchema = z.object({
  shape: z.enum(AVATAR_SHAPES),
  color: z.enum(AVATAR_COLORS),
});

const nicknameField = z.string().max(64);
const codeField = z
  .string()
  .transform((s) => s.trim().toUpperCase())
  .pipe(z.string().regex(CODE_PATTERN));
const tokenField = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

export const clientEvents = {
  'room:create': z.object({ nickname: nicknameField, avatar: avatarSchema }).strict(),
  'room:join': z
    .object({
      code: codeField,
      nickname: nicknameField,
      avatar: avatarSchema,
      token: tokenField.optional(),
    })
    .strict(),
  'room:leave': z.object({}).strict(),
} as const;

export type ClientEventName = keyof typeof clientEvents;
export type ClientPayload<E extends ClientEventName> = z.infer<(typeof clientEvents)[E]>;

export type ErrorCode =
  | 'invalid_payload'
  | 'nickname_length'
  | 'nickname_chars'
  | 'room_not_found'
  | 'room_full'
  | 'not_in_room'
  | 'already_in_room';

export type Ack<T> = (response: ({ ok: true } & T) | { ok: false; error: ErrorCode }) => void;
