import { io } from 'socket.io-client';

const ACK_TIMEOUT_MS = 5000;

export function connect() {
  return io({
    transports: ['websocket', 'polling'],
    // En pleine partie, chaque seconde compte : on retente vite, sans attendre 5 s.
    reconnectionDelay: 500,
    reconnectionDelayMax: 2000,
  });
}

/** Envoie un événement et attend l'accusé du serveur ; renvoie `{ ok: false, error: 'network' }` en cas de silence. */
export async function request(socket, event, payload, timeoutMs = ACK_TIMEOUT_MS) {
  try {
    return await socket.timeout(timeoutMs).emitWithAck(event, payload);
  } catch {
    return { ok: false, error: 'network' };
  }
}
