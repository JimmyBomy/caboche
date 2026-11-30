import { io } from 'socket.io-client';

const ACK_TIMEOUT_MS = 5000;

export function connect() {
  return io({ transports: ['websocket', 'polling'] });
}

/** Envoie un événement et attend l'accusé du serveur ; renvoie `{ ok: false, error: 'network' }` en cas de silence. */
export async function request(socket, event, payload) {
  try {
    return await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(event, payload);
  } catch {
    return { ok: false, error: 'network' };
  }
}
