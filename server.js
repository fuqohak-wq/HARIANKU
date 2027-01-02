import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import nasehatHandler from './api/nasehat.js';
import cekPerintahHandler from './api/cek-perintah.js';
import telegramHandler from './api/telegram.js';
import telegramCronHandler from './api/telegram-cron.js';
import telegramSetupHandler from './api/telegram-setup.js';
import syncMurojaahHandler from './api/sync-murojaah.js';
import sheetHandler from './api/sheet.js';
import fitnessHandler from './api/fitness.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;
const HOST = '0.0.0.0';

app.all('/api/nasehat', express.json({ limit: '64kb' }), async (req, res) => {
  await nasehatHandler(req, res);
});

app.options('/api/cek-perintah', async (req, res) => {
  await cekPerintahHandler(req, res);
});

app.get('/api/cek-perintah', async (req, res) => {
  await cekPerintahHandler(req, res);
});

app.post('/api/cek-perintah', express.json({ limit: '1mb' }), async (req, res) => {
  await cekPerintahHandler(req, res);
});

app.all('/api/telegram', express.json({ limit: '256kb' }), async (req, res) => {
  await telegramHandler(req, res);
});

app.all('/api/telegram-cron', express.json({ limit: '64kb' }), async (req, res) => {
  await telegramCronHandler(req, res);
});

app.all('/api/telegram-setup', express.json({ limit: '64kb' }), async (req, res) => {
  await telegramSetupHandler(req, res);
});

app.all('/api/sync-murojaah', express.json({ limit: '64kb' }), async (req, res) => {
  await syncMurojaahHandler(req, res);
});

app.all('/api/sheet', express.json({ limit: '64kb' }), async (req, res) => {
  await sheetHandler(req, res);
});

app.all('/api/fitness', express.json({ limit: '64kb' }), async (req, res) => {
  await fitnessHandler(req, res);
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
