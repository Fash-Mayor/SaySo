import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { getServerDeck } from './server/deckRegistry.ts';
import { SaysoRoomManager } from './server/roomManager.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  const deck = getServerDeck();
  const roomManager = new SaysoRoomManager(deck);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      deckCounts: {
        forbidden: deck.byMode.forbidden.length,
        opposites: deck.byMode.opposites.length,
        clues: deck.byMode.clues.length,
      },
    });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const rawCode = String(req.params.code ?? '');
    if (!/^[A-Za-z0-9]{4,8}$/.test(rawCode)) {
      res.status(400).json({ exists: false, message: 'Invalid room code format.' });
      return;
    }
    res.json(roomManager.getPublicRoomInfo(rawCode));
  });

  const server = http.createServer(app);

  // Attach WebSocket server strictly on /ws so it coexists cleanly with Vite
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = request.url?.split('?')[0];
    if (urlPath === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (IS_PROD) {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    roomManager.attachConnection(ws);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[SaySo] Listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
  });

  const shutdown = () => {
    roomManager.dispose();
    wss.close();
    server.close();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

bootstrap().catch((err) => {
  console.error('[SaySo] Failed to start server:', err);
  process.exit(1);
});
