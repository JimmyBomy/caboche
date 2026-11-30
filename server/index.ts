import { config } from './config.js';
import { createCabocheServer } from './app.js';

const server = createCabocheServer();

server.httpServer.listen(config.port, config.host, () => {
  console.log(`Caboche écoute sur http://localhost:${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void server.close().then(() => process.exit(0));
  });
}
