import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createApiApp, isSocialCrawlerUserAgent, renderCrawlerPreviewHtml } from './server/app.ts';
import { initWebSocketServer } from './server/realtime.ts';

async function startServer() {
  const app = createApiApp();
  const httpServer = http.createServer(app);
  initWebSocketServer(httpServer);

  const isProd = process.env.NODE_ENV === 'production';

  app.get('/', async (req, res, next) => {
    if (!isSocialCrawlerUserAgent(req.headers['user-agent'])) {
      next();
      return;
    }
    try {
      const html = await renderCrawlerPreviewHtml(req);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(html);
    } catch {
      next();
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Campus Chat server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
