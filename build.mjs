import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

// 1. Validate server and serverless function syntax
for (const file of [
  'server.js',
  'api/nasehat.js',
  'api/cek-perintah.js',
  'api/_lib/sheets.js',
  'api/_lib/telegram.js',
  'api/sheet.js',
  'api/telegram.js',
  'api/telegram-cron.js',
  'api/telegram-setup.js',
  'api/sync-murojaah.js',
  'api/_lib/fitness-plan.js',
  'api/fitness.js',
]) {
  const fullPath = path.join(__dirname, file);
  if (fs.existsSync(fullPath)) {
    execFileSync(process.execPath, ['--check', fullPath], { stdio: 'inherit' });
  }
}

// 2. Clean and recreate static output directory for Vercel / static hosting
fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

// 3. Copy only public static web files (exclude server.js, build.mjs, api/, configs)
const staticAllowList = new Set(['manifest.json', 'sw.js']);
const staticExtRegex = /\.(html|png|ico|svg|webp|jpg|jpeg|gif|css)$/i;

for (const entry of fs.readdirSync(__dirname, { withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const name = entry.name;
  if (staticExtRegex.test(name) || staticAllowList.has(name)) {
    fs.copyFileSync(path.join(__dirname, name), path.join(distDir, name));
  }
}

// 4. Copy fitness exercise illustration assets
const fitnessAssetsSrc = path.join(__dirname, 'fitness-assets');
if (fs.existsSync(fitnessAssetsSrc)) {
  const fitnessAssetsDst = path.join(distDir, 'fitness-assets');
  fs.cpSync(fitnessAssetsSrc, fitnessAssetsDst, { recursive: true });
}

console.log('Static build complete -> dist/');
