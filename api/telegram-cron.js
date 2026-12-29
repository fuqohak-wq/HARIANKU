import { isSheetBridgeConfigured, postSheetAction } from './_lib/sheets.js';
import {
  buildMenuKeyboardFromSnapshot,
  buildRekapFromSnapshot,
  getBotToken,
  getLiveSnapshot,
  sendMsg,
  timeWib,
  verifyBearerCron,
} from './_lib/telegram.js';

export const config = {
  maxDuration: 20,
};

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const auth = verifyBearerCron(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }

  const job = String(req.query?.job || new URL(req.url || '/', 'http://localhost').searchParams.get('job') || 'test').toLowerCase();
  const tokUtama = getBotToken('utama');
  const tokMurojaah = getBotToken('murojaah') || tokUtama;
  const tokOlahraga = getBotToken('olahraga') || tokUtama;
  const snap = await getLiveSnapshot();

  let result = { ok: false };

  if (job === 'pagi') {
    const rows = buildMenuKeyboardFromSnapshot(snap);
    result = await sendMsg(
      tokUtama,
      `🌅 *ASSALAMU'ALAIKUM — TARGET HARI INI (${snap.tanggal})*\nDaftar live langsung dari tab RUTINITAS:`,
      rows.length ? { replyMarkup: { inline_keyboard: rows } } : {}
    );
  } else if (job === 'minum') {
    if ((snap.minum || 0) < 10) {
      result = await sendMsg(
        tokUtama,
        `🚰 *Pengingat Minum Air (${timeWib()} WIB)*\nProgress hari ini: *${snap.minum || 0}/10* gelas.`,
        { replyMarkup: { inline_keyboard: [[{ text: '🚰 +1 Gelas Sekarang', callback_data: 'DONE_MINUM' }]] } }
      );
    } else {
      result = { ok: true, skipped: 'Target minum sudah tuntas' };
    }
  } else if (job === 'olahraga') {
    const belumOlahraga = (snap.belum || []).some((r) => /olahraga|fitness|fitnes|gym/i.test(r.kegiatan));
    if (!snap.fromSheet || belumOlahraga) {
      result = await sendMsg(
        tokOlahraga,
        `🏋️ *WAKTUNYA GYM / FITNESS (${timeWib()} WIB)*\nPilih status (otomatis hilang dari /menu Bot Utama):`,
        {
          replyMarkup: {
            inline_keyboard: [
              [{ text: '🏋️ Sudah Gym / Fitness', callback_data: 'GYM_DONE' }],
              [{ text: '🏃 Sudah Olahraga Ringan', callback_data: 'GYM_LIGHT' }],
              [{ text: '⏭️ Belum / Nanti', callback_data: 'GYM_SKIP' }],
            ],
          },
        }
      );
    } else {
      result = { ok: true, skipped: 'Olahraga sudah HADIR di RUTINITAS' };
    }
  } else if (job === 'murojaah') {
    const belumMurojaah = (snap.belum || []).some((r) => /murojaah|murajaah/i.test(r.kegiatan));
    if (!snap.fromSheet || belumMurojaah) {
      result = await sendMsg(
        tokMurojaah,
        `📖 *Pengingat Murojaah (${timeWib()} WIB)*\nSempatkan menjaga hafalan hari ini.`,
        { replyMarkup: { inline_keyboard: [[{ text: '✅ Selesai Murojaah', callback_data: 'MUR_DONE' }]] } }
      );
    } else {
      result = { ok: true, skipped: 'Semua baris MUROJAAH sudah HADIR' };
    }
  } else if (job === 'rekap') {
    result = await sendMsg(tokUtama, buildRekapFromSnapshot(snap));
  } else if (job === 'reset_harian') {
    if (!isSheetBridgeConfigured()) {
      return res.status(200).json({ ok: true, job, skipped: 'SHEETS_BRIDGE_URL belum diatur' });
    }
    const archived = await postSheetAction('reset_daily', {});
    if (archived.ok && tokUtama) {
      const a = archived.archived || {};
      await sendMsg(
        tokUtama,
        `🌙 *RESET 00:00 WIB SELESAI*\nArsip ke LOG_DAILY: *${a.hadir || 0}* HADIR • Mood *${a.moodScore || 0}* • HP *${a.hpMinutes || 0} mnt* • Wirid *${Number(a.wiridTotal || 0).toLocaleString('id-ID')}*\nStatus RUTINITAS sudah bersih untuk hari baru.`
      );
    }
    return res.status(archived.ok ? 200 : 502).json({ ok: Boolean(archived.ok), job, archived });
  } else {
    result = await sendMsg(
      tokUtama,
      `✅ *Tes Bot Telegram Vercel Berhasil!*\nWaktu: ${timeWib()} WIB (${snap.tanggal})\nSheet Bridge: *${snap.fromSheet ? 'TERHUBUNG' : 'Belum diatur'}*`
    );
  }

  return res.status(result.ok ? 200 : 500).json({ ok: Boolean(result.ok), job, result });
}
