import { describe, expect, it } from 'vitest';
import { AttemptLimiter, clientIp } from '../../server/net/rateLimit.js';

describe("limite d'essais", () => {
  it('refuse au-delà du plafond puis libère après la fenêtre', () => {
    let t = 0;
    const limiter = new AttemptLimiter(3, 1000, () => t);
    expect([1, 2, 3].map(() => limiter.hit('a'))).toEqual([true, true, true]);
    expect(limiter.hit('a')).toBe(false);
    expect(limiter.blocked('a')).toBe(true);
    expect(limiter.hit('b')).toBe(true);
    t = 1001;
    expect(limiter.blocked('a')).toBe(false);
    expect(limiter.hit('a')).toBe(true);
  });

  it('lit X-Real-IP seulement derrière la boucle locale', () => {
    const req = (addr: string, real?: string) => ({
      headers: real ? { 'x-real-ip': real } : {},
      socket: { remoteAddress: addr },
    });
    expect(clientIp(req('127.0.0.1', '1.2.3.4') as never)).toBe('1.2.3.4');
    expect(clientIp(req('8.8.8.8', '1.2.3.4') as never)).toBe('8.8.8.8');
  });
});
