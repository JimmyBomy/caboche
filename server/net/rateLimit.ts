import type { IncomingMessage } from 'node:http';

/**
 * Compteur à fenêtre glissante, par clé (adresse IP). Sert à freiner celui qui essaie
 * des codes de salon au hasard : au-delà de `max` coups sur `windowMs`, on refuse.
 */
export class AttemptLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Vrai si la clé est déjà au plafond (sans rien compter). */
  blocked(key: string): boolean {
    return this.recent(key).length >= this.max;
  }

  /** Compte un coup. Faux s'il dépasse le plafond. */
  hit(key: string): boolean {
    const recent = this.recent(key);
    if (recent.length >= this.max) return false;
    recent.push(this.now());
    this.hits.set(key, recent);
    return true;
  }

  private recent(key: string): number[] {
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter((x) => t - x < this.windowMs);
    if (recent.length === 0) this.hits.delete(key);
    else this.hits.set(key, recent);
    return recent;
  }

  /** Oublie les clés inactives. */
  sweep(): void {
    for (const key of [...this.hits.keys()]) this.recent(key);
  }
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/** Adresse du visiteur : derrière nginx (boucle locale), on lit l'en-tête X-Real-IP posé par lui. */
export function clientIp(
  req: Pick<IncomingMessage, 'headers' | 'socket'>,
  fallback?: string,
): string {
  const address = fallback ?? req.socket.remoteAddress ?? 'inconnue';
  if (!LOOPBACK.has(address)) return address;
  const real = req.headers['x-real-ip'];
  return typeof real === 'string' && real.length < 64 ? real : address;
}
