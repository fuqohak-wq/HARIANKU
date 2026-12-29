import {
  buildMenuKeyboard,
  buildRekapText,
  getBotToken,
  getDailyState,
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
  const state = await getDailyState();

  let result = { ok: false };

  if (job === 'pagi') {
    const rows = buildMenuKeyboard(state);
    result = await sendMsg(
      tokUtama,
      `🌅 *ASSALAMU'ALAIKUM — TARGET HARI INI (${state.tanggal})*\nMulai dari Subuh, Murojaah, & disiplin hari ini.`,
      rows.length ? { replyMarkup: { inline_keyboard: rows } } : {}
    );
  } else if (job === 'minum') {
    if ((state.minum || 0) < 10) {
      result = await sendMsg(
        tokUtama,
        `🚰 *Pengingat Minum Air (${timeWib()} WIB)*\nProgress hari ini: *${state.minum || 0}/10* gelas.`,
        { replyMarkup: { inline_keyboard: [[{ text: '🚰 +1 Gelas Sekarang', callback_data: 'DONE_MINUM' }]] } }
      );
    } else {
      result = { ok: true, skipped: 'Target minum sudah tuntas' };
    }
  } else if (job === 'olahraga') {
    if (!state.done.olahraga) {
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
      result = { ok: true, skipped: 'Olahraga sudah selesai' };
    }
  } else if (job === 'murojaah') {
    if (!state.done.murojaah) {
      result = await sendMsg(
        tokMurojaah,
        `📖 *Pengingat Murojaah (${timeWib()} WIB)*\nSempatkan menjaga hafalan hari ini.`,
        { replyMarkup: { inline_keyboard: [[{ text: '✅ Selesai Murojaah', callback_data: 'MUR_DONE' }]] } }
      );
    } else {
      result = { ok: true, skipped: 'Murojaah sudah selesai' };
    }
  } else if (job === 'rekap') {
    result = await sendMsg(tokUtama, buildRekapText(state));
  } else {
    result = await sendMsg(tokUtama, `✅ *Tes Bot Telegram Vercel Berhasil!*\nWaktu server: ${timeWib()} WIB (${state.tanggal})`);
  }

  return res.status(result.ok ? 200 : 500).json({ ok: Boolean(result.ok), job, result });
}
