import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createCabocheServer, type CabocheServer } from '../../server/app.js';

export interface TestServer {
  server: CabocheServer;
  url: string;
  client(): Promise<Socket>;
  close(): Promise<void>;
}

export async function startServer(
  options: Parameters<typeof createCabocheServer>[0] = {},
): Promise<TestServer> {
  // Un dossier de données neuf par serveur : rien ne fuit d'un test à l'autre.
  const dataDir = options.dataDir ?? mkdtempSync(join(tmpdir(), 'caboche-test-'));
  const server = createCabocheServer({ ...options, dataDir });
  await new Promise<void>((resolve) => server.httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = server.httpServer.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;
  const clients: Socket[] = [];
  return {
    server,
    url,
    client: () =>
      new Promise((resolve, reject) => {
        const socket = ioClient(url, {
          transports: ['websocket'],
          reconnection: false,
          forceNew: true,
        });
        clients.push(socket);
        socket.once('connect', () => resolve(socket));
        socket.once('connect_error', reject);
      }),
    close: async () => {
      for (const c of clients) c.disconnect();
      await server.close();
    },
  };
}

export const avatar = { shape: 'rond', color: 'menthe' } as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyAck = any;

export function nextEvent<T = AnyAck>(socket: Socket, event: string, timeoutMs = 2000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Pas d'événement ${event}`)), timeoutMs);
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

/** Crée un salon puis y entre avec le jeton, comme le fait la page d'accueil. */
export async function createAndEnter(t: TestServer, nickname: string) {
  const creator = await t.client();
  const created: AnyAck = await creator.emitWithAck('room:create', { nickname, avatar });
  const joined: AnyAck = await creator.emitWithAck('room:join', {
    code: created.code,
    nickname,
    avatar,
    token: created.token,
  });
  return { socket: creator, code: created.code as string, token: created.token as string, joined };
}

/** Attend le premier `room:state` qui vérifie la condition (les diffusions précédentes sont ignorées). */
export function waitForState(
  socket: Socket,
  predicate: (state: AnyAck) => boolean,
  timeoutMs = 2000,
) {
  return new Promise<AnyAck>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('room:state', listener);
      reject(new Error('État attendu jamais reçu'));
    }, timeoutMs);
    const listener = (state: AnyAck) => {
      if (!predicate(state)) return;
      clearTimeout(timer);
      socket.off('room:state', listener);
      resolve(state);
    };
    socket.on('room:state', listener);
  });
}
