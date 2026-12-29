import {
  escapeMd,
  getBotToken,
  getDailyState,
  getEnv,
  safeEqual,
  saveDailyState,
  sendMsg,
  timeWib,
} from './_lib/telegram.js';

export const config = {
  maxDuration: 15,
};

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const state = await getDailyState();
    return res.status(200).json({ ok: true, state });
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  // Optional shared secret for external callers like Hugging Face main.py
  const syncSecret = getEnv('SYNC_SECRET');
  if (syncSecret) {
    const auth = String(req.headers.authorization || '');
    const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const hdr = String(req.headers['x-sync-secret'] || '').trim();
    const origin = String(req.headers.origin || '');
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    let sameOrigin = false;
    if (origin && host) {
      try {
        sameOrigin = new URL(origin).host === host;
      } catch {
        sameOrigin = false;
      }
    }
    if (!sameOrigin && !safeEqual(bearer || hdr, syncSecret)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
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
  const summary = String(body.summary || body.detail || '').trim().slice(0, 200);
  const state = await getDailyState();
  const tokUtama = getBotToken('utama');

  if (action === 'sync_murojaah') {
    state.done.murojaah = true;
    state.done.membaca = true;
    if (summary) state.murojaahLog.push({ jam: timeWib(), note: summary });
    await saveDailyState(state);
    if (tokUtama) {
      await sendMsg(tokUtama, `📖 *Sinkron Murojaah → MEMBACA (${timeWib()} WIB)*\n${escapeMd(summary || 'Sesi Murojaah selesai')}`);
    }
    return res.status(200).json({ ok: true, action, tanggal: state.tanggal });
  }

  if (action === 'sync_tafsir') {
    state.done.membaca = true;
    state.membacaDetail = summary || 'Belajar Tafsir';
    await saveDailyState(state);
    return res.status(200).json({ ok: true, action, tanggal: state.tanggal });
  }

  if (action === 'sync_olahraga') {
    state.done.olahraga = true;
    state.olahragaDetail = summary || 'Olahraga';
    await saveDailyState(state);
    if (tokUtama) {
      await sendMsg(tokUtama, `🏋️ *Sinkron Olahraga (${timeWib()} WIB)*\n${escapeMd(summary || 'Olahraga selesai')}`);
    }
    return res.status(200).json({ ok: true, action, tanggal: state.tanggal });
  }

  if (action === 'sync_minum') {
    state.minum = (state.minum || 0) + 1;
    await saveDailyState(state);
    return res.status(200).json({ ok: true, action, minum: state.minum });
  }

  return res.status(400).json({ ok: false, error: 'Action tidak dikenal' });
}
