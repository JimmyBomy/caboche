import { describe, expect, it } from 'vitest';
import {
  cleanNickname,
  newPublicId,
  newSessionToken,
  uniqueNickname,
  validateNickname,
} from '../../server/rooms/identity.js';

describe('pseudos', () => {
  it.each(['Jo', 'Zinédine', 'kevin_08', 'Le-Boss', 'La Fusée', 'Ça va 2', 'abcdefghijklmnop'])(
    'accepte « %s »',
    (nickname) => expect(validateNickname(nickname)).toBeNull(),
  );

  it.each([
    ['A', 'nickname_length'],
    ['abcdefghijklmnopq', 'nickname_length'],
    ['Jo 🔥', 'nickname_chars'],
    ['🔥🔥', 'nickname_chars'],
    ['a  b', 'nickname_chars'],
    ['<b>yo</b>', 'nickname_chars'],
    ['jo.lo', 'nickname_chars'],
  ])('refuse « %s »', (nickname, error) => expect(validateNickname(nickname)).toBe(error));

  it('nettoie les espaces en trop', () => {
    expect(cleanNickname('  La   Fusée ')).toBe('La Fusée');
  });

  it('ajoute un suffixe si le pseudo est pris, sans tenir compte de la casse', () => {
    expect(uniqueNickname('Jo', ['jo'])).toBe('Jo2');
    expect(uniqueNickname('Jo', ['Jo', 'Jo2'])).toBe('Jo3');
    expect(uniqueNickname('Jo', ['Max'])).toBe('Jo');
  });

  it('reste sous 16 caractères avec le suffixe', () => {
    const name = 'abcdefghijklmnop';
    const result = uniqueNickname(name, [name]);
    expect(result).toBe('abcdefghijklmno2');
    expect([...result]).toHaveLength(16);
  });
});

describe('jetons', () => {
  it('donne un jeton de session de 128 bits, unique', () => {
    const tokens = new Set(Array.from({ length: 1000 }, newSessionToken));
    expect(tokens.size).toBe(1000);
    for (const token of tokens) expect(Buffer.from(token, 'base64url')).toHaveLength(16);
  });

  it('donne un identifiant public distinct du jeton', () => {
    expect(newPublicId()).toMatch(/^[0-9a-f]{16}$/);
  });
});
