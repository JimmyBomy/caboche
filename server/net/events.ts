import { z } from 'zod';
import {
  AVATAR_COLORS,
  AVATAR_EXTRAS,
  AVATAR_EYES,
  AVATAR_MOUTHS,
  AVATAR_SHAPES,
} from '../rooms/identity.js';
import { settingsSchema } from '../game/settings.js';
import { CODE_PATTERN } from '../rooms/codes.js';

/**
 * Schémas de tous les événements client vers serveur.
 * Le pseudo est seulement borné ici ; ses règles fines sont dans `identity.ts`
 * pour renvoyer un message d'erreur précis.
 */
export const avatarSchema = z.object({
  shape: z.enum(AVATAR_SHAPES),
  color: z.enum(AVATAR_COLORS),
  eyes: z.enum(AVATAR_EYES).optional(),
  mouth: z.enum(AVATAR_MOUTHS).optional(),
  extra: z.enum(AVATAR_EXTRAS).optional(),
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
      /** Identifiant secret de l'appareil, pour le classement. */
      player: tokenField.optional(),
      /** Questions déjà vues sur cet appareil, pour ne pas les resservir. */
      seen: z
        .array(z.string().regex(/^[a-z0-9-]{1,40}$/))
        .max(3000)
        .optional(),
    })
    .strict(),
  'room:leave': z.object({}).strict(),
  /** Le client redemande l'état complet (retour d'un onglet en veille, état qui n'avance plus). */
  'room:sync': z.object({}).strict(),
  'room:visibility': z.object({ isPublic: z.boolean() }).strict(),
  'room:kick': z.object({ id: z.string().regex(/^[0-9a-f]{16}$/) }).strict(),
  'room:mute': z.object({ id: z.string().regex(/^[0-9a-f]{16}$/), muted: z.boolean() }).strict(),
  'chat:send': z.object({ text: z.string().max(400) }).strict(),
  'game:settings': settingsSchema,
  'game:start': z.object({}).strict(),
  'game:answer': z.object({ text: z.string().max(80) }).strict(),
  'game:restart': z.object({}).strict(),
  'game:lobby': z.object({}).strict(),
} as const;

export type ClientEventName = keyof typeof clientEvents;
export type ClientPayload<E extends ClientEventName> = z.infer<(typeof clientEvents)[E]>;

export type ErrorCode =
  | 'invalid_payload'
  | 'nickname_length'
  | 'nickname_chars'
  | 'room_not_found'
  | 'room_full'
  | 'kicked'
  | 'not_found'
  | 'not_in_room'
  | 'already_in_room'
  | 'not_host'
  | 'game_running'
  | 'no_game'
  | 'no_questions'
  | 'not_now'
  | 'already_found'
  | 'no_tries_left'
  | 'too_fast'
  | 'muted'
  | 'chat_empty'
  | 'chat_too_fast'
  | 'chat_spoiler'
  | 'too_many_attempts';

export type Ack<T> = (response: ({ ok: true } & T) | { ok: false; error: ErrorCode }) => void;
