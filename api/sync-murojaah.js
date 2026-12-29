import { isSheetBridgeConfigured, postSheetAction } from './_lib/sheets.js';
import {
  askGeminiCoach,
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

const HP_WARN_THRESHOLDS = [60, 90, 120, 180];

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const state = await getDailyState();
    return res.status(200).json({ ok: true, state, sheetBridge: isSheetBridgeConfigured() });
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  // Optional shared secret for external callers (Hugging Face main.py, MacroDroid/Tasker)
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

  // Aturan pengguna: semua baris MUROJAAH ditandai HADIR; MEMBACA terpisah!
  if (action === 'sync_murojaah') {
    state.done.murojaah = true;
    if (summary) state.murojaahLog.push({ jam: timeWib(), note: summary });
    await saveDailyState(state);

    let sheetRes = null;
    if (isSheetBridgeConfigured()) {
      sheetRes = await postSheetAction('sync_murojaah', { summary: summary || 'Sesi Murojaah selesai' });
    }
    const rowNames = Array.isArray(sheetRes?.updated) && sheetRes.updated.length
      ? sheetRes.updated.map((u) => u.nama).join(', ')
      : 'semua baris MUROJAAH';
    if (tokUtama) {
      await sendMsg(tokUtama, `📖 *Sinkron Murojaah (${timeWib()} WIB)*\nHADIR: *${escapeMd(rowNames)}*\n${escapeMd(summary || 'Sesi Murojaah selesai')}`);
    }
    return res.status(200).json({ ok: true, action, tanggal: state.tanggal, sheet: sheetRes });
  }

  if (action === 'sync_tafsir' || action === 'sync_membaca') {
    state.done.membaca = true;
    state.membacaDetail = summary || 'Belajar Tafsir / Membaca';
    await saveDailyState(state);
    const sheetRes = isSheetBridgeConfigured()
      ? await postSheetAction(action, { summary: state.membacaDetail })
      : null;
    return res.status(200).json({ ok: true, action, tanggal: state.tanggal, sheet: sheetRes });
  }

  if (action === 'sync_olahraga') {
    state.done.olahraga = true;
    state.olahragaDetail = summary || 'Olahraga';
    await saveDailyState(state);
    const sheetRes = isSheetBridgeConfigured()
      ? await postSheetAction('sync_olahraga', { detail: state.olahragaDetail })
      : null;
    if (tokUtama) {
      await sendMsg(tokUtama, `🏋️ *Sinkron Olahraga (${timeWib()} WIB)*\n${escapeMd(state.olahragaDetail)}`);
    }
    return res.status(200).json({ ok: true, action, tanggal: state.tanggal, sheet: sheetRes });
  }

  if (action === 'sync_minum') {
    const amount = Math.max(1, parseInt(body.amount || 1, 10) || 1);
    state.minum = (state.minum || 0) + amount;
    await saveDailyState(state);
    const sheetRes = isSheetBridgeConfigured()
      ? await postSheetAction('sync_minum', { amount })
      : null;
    const total = Number(sheetRes?.minum || state.minum);
    return res.status(200).json({ ok: true, action, minum: total, sheet: sheetRes });
  }

  if (action === 'sync_wiridan') {
    const total = Math.max(0, parseInt(body.total || 0, 10) || 0);
    state.zikir = total;
    await saveDailyState(state);
    const sheetRes = isSheetBridgeConfigured()
      ? await postSheetAction('sync_wiridan', { total, label: String(body.label || 'Web').slice(0, 40) })
      : null;
    return res.status(200).json({ ok: true, action, total, sheet: sheetRes });
  }

  if (action === 'sync_hp') {
    const minutes = Math.max(0, Math.round(Number(body.minutes || 0)));
    const source = String(body.source || 'web').slice(0, 40);
    state.hpMinutes = minutes;

    let sheetRes = null;
    if (isSheetBridgeConfigured()) {
      sheetRes = await postSheetAction('sync_hp', { minutes, source });
    }

    // Nasehat otomatis Gemini jika melewati ambang batas (tanpa spam berulang)
    let advice = '';
    let triggeredThreshold = null;
    const warned = Array.isArray(state.hpWarnedLevels) ? state.hpWarnedLevels : [];
    for (const thr of HP_WARN_THRESHOLDS) {
      if (minutes >= thr && !warned.includes(thr)) {
        triggeredThreshold = thr;
      }
    }
    if (triggeredThreshold !== null || body.requestAdvice) {
      const labelDurasi = `${minutes} menit`;
      advice = await askGeminiCoach('Pembatasan HP', 'HP_WARN', labelDurasi);
      if (triggeredThreshold !== null) {
        warned.push(triggeredThreshold);
        state.hpWarnedLevels = warned;
        if (tokUtama) {
          await sendMsg(tokUtama, `📱 *Peringatan Layar HP (${minutes} mnt)*\n\n${advice}`);
        }
      }
    }

    await saveDailyState(state);
    return res.status(200).json({ ok: true, action, minutes, advice, triggeredThreshold, sheet: sheetRes });
  }

  return res.status(400).json({ ok: false, error: 'Action tidak dikenal' });
}
