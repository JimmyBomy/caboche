export const config = {
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '0.0.0.0',
  maxPlayers: 16,
  maxPacketBytes: 2048,
  /** Délai avant de retirer un joueur déconnecté. */
  disconnectGraceMs: 60_000,
  /** Délai avant de détruire un salon vide. */
  emptyRoomTtlMs: 60_000,
} as const;
