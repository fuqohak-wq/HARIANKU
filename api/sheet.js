import { fetchRoutineChart, fetchSheetStatus, isSheetBridgeConfigured, postSheetAction } from './_lib/sheets.js';
import { getDailyState, getEnv, isRedisConfigured, safeEqual } from './_lib/telegram.js';

export const config = {
  maxDuration: 15,
};

function isSameOrigin(req) {
  const origin = String(req.headers.origin || '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function isAuthorizedPost(req) {
  const syncSecret = getEnv('SYNC_SECRET');
  if (!syncSecret) return true;
  if (isSameOrigin(req)) return true;
  const auth = String(req.headers.authorization || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const hdr = String(req.headers['x-sync-secret'] || '').trim();
  return safeEqual(bearer || hdr, syncSecret);
}

const ALLOWED_POST_ACTIONS = new Set([
  'mark_row',
  'complete_tugas',
  'sync_murojaah',
  'sync_tafsir',
  'sync_membaca',
  'sync_menulis',
  'sync_english',
  'sync_olahraga',
  'sync_minum',
  'sync_wiridan',
  'sync_hp',
]);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    if (!isSheetBridgeConfigured()) {
      return res.status(200).json({ ok: false, configured: false, message: 'SHEETS_BRIDGE_URL belum diatur di Vercel.' });
    }
    const action = String(
      req.query?.action || new URL(req.url || '/', 'http://localhost').searchParams.get('action') || 'status'
    ).toLowerCase();

    if (action === 'routine_chart') {
      const chart = await fetchRoutineChart(30);
      return res.status(chart.ok ? 200 : 502).json(chart);
    }

    const status = await fetchSheetStatus();
    if (status.ok && isRedisConfigured()) {
      try {
        const dayState = await getDailyState();
        const resetAt = Number(dayState.wiridResetAt || 0);
        const updatedAt = Number(dayState.wiridUpdatedAt || 0);
        if (updatedAt > 0 || resetAt > 0) {
          const isFreshReset = resetAt > 0 && resetAt === updatedAt;
          status.wiridResetAt = resetAt;
          status.wiridUpdatedAt = updatedAt;
          if (isFreshReset) {
            status.wiridIstighfar = Number(dayState.wiridIstighfar || 0);
            status.wiridSholawat = Number(dayState.wiridSholawat || 0);
            status.wiridTotal = Math.max(Number(dayState.zikir || 0), status.wiridIstighfar, status.wiridSholawat);
          } else {
            status.wiridIstighfar = Math.max(Number(status.wiridIstighfar || 0), Number(dayState.wiridIstighfar || 0));
            status.wiridSholawat = Math.max(Number(status.wiridSholawat || 0), Number(dayState.wiridSholawat || 0));
            status.wiridTotal = Math.max(Number(status.wiridTotal || 0), Number(dayState.zikir || 0), status.wiridIstighfar, status.wiridSholawat);
          }
        }
        if (Number(dayState.kaloriOut || 0) > Number(status.kaloriKeluar || 0)) {
          status.kaloriKeluar = Number(dayState.kaloriOut);
        }
      } catch {}
    }
    return res.status(status.ok ? 200 : 502).json(status);
  }

  if (req.method === 'POST') {
    if (!isAuthorizedPost(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }

    let body = {};
    if (typeof req.body === 'string') {
      try {
        body = JSON.parse(req.body || '{}') || {};
      } catch {
        return res.status(400).json({ ok: false, error: 'Invalid JSON body' });
      }
    } else if (req.body && typeof req.body === 'object') {
      body = req.body;
    }

    const action = String(body.action || '').toLowerCase();
    if (!ALLOWED_POST_ACTIONS.has(action)) {
      return res.status(400).json({ ok: false, error: 'Action tidak diizinkan' });
    }

    const result = await postSheetAction(action, body);
    return res.status(result.ok ? 200 : (result.configured ? 502 : 503)).json(result);
  }

  return res.status(405).json({ ok: false, error: 'Method not allowed' });
}
