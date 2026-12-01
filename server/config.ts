import { fileURLToPath } from 'node:url';

export const config = {
  /** Dossier où le serveur peut écrire (propositions de questions). */
  dataDir: process.env.CABOCHE_DATA_DIR ?? fileURLToPath(new URL('../var/', import.meta.url)),
  /**
   * Empreinte scrypt (« sel:empreinte ») du mot de passe de la page /admin.
   * Le mot de passe lui-même n'est nulle part dans le dépôt.
   */
  adminHash:
    process.env.CABOCHE_ADMIN_HASH ??
    'e84fd504ad7c6d607273db82a6a1e531:6383e04ba650c253c11174cbe6b4c6611f047304fce74aed46bfe0cade353ff9',
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '0.0.0.0',
  maxPlayers: 16,
  /**
   * Taille maximale d'un message. L'entrée dans un salon porte la liste des questions déjà
   * vues sur l'appareil (jusqu'à 3 000 identifiants) : à 2 Ko, la connexion était coupée
   * dès une quinzaine de parties jouées, et la mémoire anti-répétition ne servait plus.
   */
  maxPacketBytes: 160_000,
  /**
   * Battement de cœur Socket.IO. Avec les valeurs par défaut (25 s + 20 s), une connexion
   * morte sans prévenir (wifi qui saute, ordinateur en veille) laissait l'écran figé
   * jusqu'à 45 s pendant que la partie continuait. Ici, elle est repérée en 15 s au plus.
   */
  pingIntervalMs: 8_000,
  pingTimeoutMs: 7_000,
  /** Délai avant de retirer un joueur déconnecté. */
  disconnectGraceMs: 60_000,
  /** Délai avant de détruire un salon vide. */
  emptyRoomTtlMs: 60_000,
} as const;
