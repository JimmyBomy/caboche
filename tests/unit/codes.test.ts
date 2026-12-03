import { describe, expect, it } from 'vitest';
import {
  CODE_ALPHABET,
  CODE_PATTERN,
  generateCode,
  isBlockedCode,
  randomCode,
} from '../../server/rooms/codes.js';

/** Générateur qui rejoue une suite fixe d'indices dans l'alphabet. */
function scripted(codes: string[]) {
  const indices = codes.flatMap((c) => [...c].map((ch) => CODE_ALPHABET.indexOf(ch)));
  let i = 0;
  return () => indices[i++ % indices.length] ?? 0;
}

describe('codes de salon', () => {
  it("n'utilise jamais I, O ni L", () => {
    expect(CODE_ALPHABET).not.toMatch(/[IOL]/);
    for (let i = 0; i < 2000; i++) expect(randomCode()).toMatch(/^[A-HJKMNP-Z]{6}$/);
  });

  it('produit 6 lettres majuscules', () => {
    for (let i = 0; i < 200; i++) expect(randomCode()).toMatch(CODE_PATTERN);
  });

  it('accepte les anciens codes à 4 lettres et les nouveaux à 6', () => {
    expect(CODE_PATTERN.test('ABCD')).toBe(true);
    expect(CODE_PATTERN.test('ABCDEF')).toBe(true);
    expect(CODE_PATTERN.test('ABCDE')).toBe(false);
    expect(CODE_PATTERN.test('ABCDEFG')).toBe(false);
  });

  it('bloque les mots vulgaires et les fragments interdits', () => {
    for (const code of [
      'FUCK',
      'SHIT',
      'PUTE',
      'CACA',
      'NAZI',
      'AFDP',
      'XSEX',
      'ASSZ',
      'KKKA',
      'WTFX',
    ]) {
      expect(isBlockedCode(code), code).toBe(true);
    }
    for (const code of ['BRAV', 'MZQT', 'HGRF', 'ABCD'])
      expect(isBlockedCode(code), code).toBe(false);
  });

  it('saute un code bloqué', () => {
    expect(generateCode(() => false, scripted(['AFDPAB', 'BRAVEZ']))).toBe('BRAVEZ');
  });

  it('saute un code déjà pris', () => {
    const taken = new Set(['ABCDEF']);
    expect(generateCode((c) => taken.has(c), scripted(['ABCDEF', 'ABCDEG']))).toBe('ABCDEG');
  });

  it('ne produit aucune collision sur 5000 salons', () => {
    const taken = new Set<string>();
    for (let i = 0; i < 5000; i++) {
      const code = generateCode((c) => taken.has(c));
      expect(taken.has(code)).toBe(false);
      expect(isBlockedCode(code)).toBe(false);
      taken.add(code);
    }
  });

  it('abandonne proprement si tout est pris', () => {
    expect(() => generateCode(() => true, scripted(['ABCDEF']))).toThrow();
  });
});
