import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import nasehatHandler from './api/nasehat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;
const HOST = '0.0.0.0';

app.all('/api/nasehat', async (req, res) => {
  await nasehatHandler(req, res);
});

app.use((req, res, next) => {
  const blocked = [
    '/server.js',
    '/build.mjs',
    '/vercel.json',
    '/bun.lock',
    '/package.json',
    '/package-lock.json',
    '/metadata.json',
    '/.env',
    '/.env.example',
  ];
  if (
    blocked.includes(req.path) ||
    req.path.startsWith('/api/') ||
    req.path.startsWith('/dist/') ||
    req.path.startsWith('/node_modules/') ||
    req.path.startsWith('/.')
  ) {
    return res.status(404).end();
  }
  next();
});

app.use(express.static(__dirname));

app.use((req, res, next) => {
  if (req.method === 'GET' && !path.extname(req.path)) {
    return res.sendFile(path.join(__dirname, 'index.html'));
  }
  next();
});

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  app.listen(PORT, HOST, () => {
    console.log(`Fuqohak Executive Tracker running at http://${HOST}:${PORT}`);
  });
}

export default app;
