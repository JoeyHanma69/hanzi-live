import { fileURLToPath } from 'node:url';
import { createGameServer } from './app.js';

const port = Number(process.env.PORT ?? 8080);
const allowedOrigin = process.env.ALLOWED_ORIGIN ?? 'http://localhost:5173';
const decksDir = fileURLToPath(new URL('../../../content/decks', import.meta.url));

const server = createGameServer({ decksDir, allowedOrigin });
server.httpServer.listen(port, () => {
  console.log(`Hanzi Live server on :${port}, allowing ${allowedOrigin}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close().then(() => process.exit(0)));
}
