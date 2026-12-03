import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import { Server } from 'socket.io';
import { config } from './config.js';
import { CODE_PATTERN } from './rooms/codes.js';
import { RoomManager, type RoomManagerOptions } from './rooms/RoomManager.js';
import { broadcastRoom, catalog, channel, registerHandlers } from './net/handlers.js';
import { loadEclairQuestions } from './questions/loader.js';
import { rememberAnswers } from './game/matcher.js';
import type { EclairQuestion } from './questions/schema.js';
import { SuggestionStore } from './suggestions/store.js';
import { registerSuggestionRoutes } from './suggestions/routes.js';
import { StatsStore } from './stats/store.js';
import { AttemptLimiter, clientIp } from './net/rateLimit.js';
import { SeenStore } from './rooms/seenStore.js';
import { registerStatsRoutes } from './stats/routes.js';

/** Le client compilé est dans `dist/client`, que le serveur tourne depuis les sources ou depuis `dist`. */
function clientDir(): string {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const fromSources = join(root, 'dist', 'client');
  return existsSync(fromSources) ? fromSources : join(root, 'client');
}

function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join('; '),
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
}

export interface CabocheServer {
  httpServer: HttpServer;
  io: Server;
  manager: RoomManager;
  stats: StatsStore;
  close(): Promise<void>;
}

export function createCabocheServer(
  options: Omit<RoomManagerOptions, 'onRoomChanged'> & {
    questions?: EclairQuestion[];
    dataDir?: string;
    adminHash?: string;
  } = {},
): CabocheServer {
  const bank = [...(options.questions ?? loadEclairQuestions())];
  rememberAnswers(bank);
  const suggestions = new SuggestionStore(options.dataDir ?? config.dataDir);
  const stats = new StatsStore(options.dataDir ?? config.dataDir);
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);

  // Essais de codes de salon : au plus 20 vérifications par minute et par adresse.
  const lookups = new AttemptLimiter(20, 60_000);
  const sweeper = setInterval(() => lookups.sweep(), 5 * 60_000);
  sweeper.unref();

  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    maxHttpBufferSize: config.maxPacketBytes,
    pingInterval: config.pingIntervalMs,
    pingTimeout: config.pingTimeoutMs,
    serveClient: false,
  });

  const manager = new RoomManager({
    ...options,
    onRoomChanged: (room, destroyed) => {
      if (destroyed) io.in(channel(room.code)).disconnectSockets(true);
      else broadcastRoom(io, room);
    },
  });
  registerHandlers(io, manager, bank, stats, new SeenStore(options.dataDir ?? config.dataDir));

  const dir = clientDir();

  app.get('/api/rooms/:code', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!lookups.hit(clientIp(req))) {
      res.status(429).json({ exists: false, error: 'too_many_attempts' });
      return;
    }
    const code = req.params.code.toUpperCase();
    const room = CODE_PATTERN.test(code) ? manager.get(code) : undefined;
    if (!room) {
      res.status(404).json({ exists: false });
      return;
    }
    res.json({ exists: true, players: room.size, maxPlayers: room.maxPlayers });
  });

  app.get('/api/rooms', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ rooms: manager.publicRooms() });
  });

  app.get('/api/catalog', (_req, res) => {
    res.json(catalog(bank));
  });

  registerSuggestionRoutes(app, suggestions, bank, options.adminHash);
  registerStatsRoutes(app, stats);

  for (const page of ['proposer', 'admin', 'classement']) {
    app.get(`/${page}`, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(join(dir, `${page}.html`));
    });
  }

  app.get('/s/:code', (req, res, next) => {
    if (!CODE_PATTERN.test(req.params.code.toUpperCase())) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(join(dir, 'room.html'));
  });

  app.use(
    express.static(dir, {
      index: 'index.html',
      setHeaders: (res, path) => {
        // Les pages sont toujours revalidées ; les fichiers à empreinte ne changent jamais.
        if (path.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
        else if (/-[A-Za-z0-9]{8,}\.(js|css)(\.map)?$/.test(path)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else res.setHeader('Cache-Control', 'public, max-age=3600');
      },
    }),
  );

  return {
    httpServer,
    io,
    manager,
    stats,
    close: async () => {
      manager.destroyAll();
      clearInterval(sweeper);
      await io.close();
    },
  };
}
