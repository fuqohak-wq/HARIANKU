import { fetchSheetStatus, isSheetBridgeConfigured, postSheetAction } from './_lib/sheets.js';
import {
  buildAgendaFromSnapshot,
  buildMenuKeyboardFromSnapshot,
  buildRekapFromSnapshot,
  claimDailySlot,
  escapeMd,
  generateFullNasehatAI,
  getBotToken,
  getLiveSnapshot,
  mainReplyKeyboard,
  sendMsg,
  tgCall,
  timeWib,
  verifyBearerCron,
} from './_lib/telegram.js';

export const config = {
  maxDuration: 25,
};

function parseStartMinutes(jamRange) {
  const m = String(jamRange || '').match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h > 23 || min > 59) return null;
  return h * 60 + min;
}

function currentWibMinutes() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date()).split(':');
  return (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
}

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

  if (job === 'diagnosa') {
    const sheetCheck = isSheetBridgeConfigured()
      ? await fetchSheetStatus()
      : { ok: false, configured: false, error: 'SHEETS_BRIDGE_URL belum diisi di Vercel' };
    const botChecks = {};
    for (const [key, tok] of [['utama', getBotToken('utama')], ['murojaah', getBotToken('murojaah')], ['olahraga', getBotToken('olahraga')]]) {
      if (!tok) {
        botChecks[key] = { configured: false };
      } else {
        const me = await tgCall(tok, 'getMe');
        const info = await tgCall(tok, 'getWebhookInfo');
        botChecks[key] = {
          configured: true,
          tokenValid: Boolean(me?.ok),
          username: me?.result?.username || '',
          webhookUrl: info?.result?.url || '',
          pendingUpdates: info?.result?.pending_update_count ?? null,
          lastError: info?.result?.last_error_message || null,
          error: me?.ok ? null : (me?.description || 'Token tidak valid'),
        };
      }
    }
    return res.status(200).json({
      ok: true,
      job: 'diagnosa',
      wib: timeWib(),
      sheet: {
        configured: Boolean(sheetCheck.configured),
        ok: Boolean(sheetCheck.ok),
        error: sheetCheck.error || null,
        totalRutinitas: sheetCheck.total ?? null,
        hadir: sheetCheck.hadir ?? null,
        moodScore: sheetCheck.moodScore ?? null,
        tugasCount: sheetCheck.tugasCount ?? null,
        ceramahCount: sheetCheck.ceramahCount ?? null,
        kampusCount: sheetCheck.kampusCount ?? null,
      },
      bots: botChecks,
    });
  }

  const snap = await getLiveSnapshot();
  let result = { ok: false };

  if (job === 'pagi') {
    const rows = buildMenuKeyboardFromSnapshot(snap);
    const advice = await generateFullNasehatAI(snap, 'pagi hari — pembuka semangat, rasa tanggung jawab tugas, kampus, ceramah, & kesehatan');
    const { text: agText } = buildAgendaFromSnapshot(snap);
    const headerMsg = `🌅 *ASSALAMU'ALAIKUM — AWALI HARI (${snap.tanggal})*\n\n🧠 *Nasehat AI Pagi:*\n${advice}\n\n📊 Rutinitas: *${snap.hadir}/${snap.total}* • Tugas: *${snap.tugasCount}* • Ceramah: *${snap.ceramahCount}* • Kampus: *${snap.kampusCount}* • HP kemarin/ini: *${snap.hpMinutes} mnt*`;

    // Kirim briefing pagi ke Bot Utama
    await sendMsg(tokUtama, headerMsg, { replyMarkup: mainReplyKeyboard() });
    await sendMsg(tokUtama, agText);
    result = await sendMsg(
      tokUtama,
      `📋 *TARGET HARI INI (Live tab RUTINITAS):*`,
      rows.length ? { replyMarkup: { inline_keyboard: rows } } : { replyMarkup: mainReplyKeyboard() }
    );

    // Kirim juga briefing pagi ke Bot Murojaah & Bot Olahraga agar tidak tertumpuk notif lain
    const rawMurojaah = getBotToken('murojaah');
    if (rawMurojaah && rawMurojaah !== tokUtama) {
      await sendMsg(rawMurojaah, `${headerMsg}\n\n${agText}`, {
        replyMarkup: { inline_keyboard: [[{ text: '✅ Selesai Murojaah', callback_data: 'MUR_DONE' }]] },
      });
    }
    const rawOlahraga = getBotToken('olahraga');
    if (rawOlahraga && rawOlahraga !== tokUtama) {
      await sendMsg(rawOlahraga, `${headerMsg}\n\n${agText}`, {
        replyMarkup: {
          inline_keyboard: [
            [{ text: '🏋️ Sudah Gym / Fitness', callback_data: 'GYM_DONE' }],
            [{ text: '🏃 Sudah Olahraga Ringan', callback_data: 'GYM_LIGHT' }],
          ],
        },
      });
    }
  } else if (job === 'nasehat' || job === 'siang') {
    const advice = await generateFullNasehatAI(snap, job === 'siang' ? 'siang hari — evaluasi progres, tugas, ceramah & HP' : 'pengingat harian');
    result = await sendMsg(
      tokUtama,
      `🧠 *NASEHAT AI (${timeWib()} WIB)*\n\n${advice}\n\n📊 Rutinitas: *${snap.hadir}/${snap.total}* • Tugas: *${snap.tugasCount}* • Ceramah: *${snap.ceramahCount}* • Kampus: *${snap.kampusCount}* • HP: *${snap.hpMinutes} mnt*`,
      { replyMarkup: mainReplyKeyboard() }
    );
  } else if (job === 'jadwal') {
    const nowMin = currentWibMinutes();
    const candidate = (snap.belum || []).filter((item) => {
      const startMin = parseStartMinutes(item.jam);
      if (startMin === null) return false;
      const diff = nowMin - startMin;
      return diff >= -10 && diff <= 25;
    });
    const due = [];
    for (const item of candidate) {
      if (await claimDailySlot(`rutinitas_${item.row}`)) due.push(item);
    }
    if (due.length > 0) {
      const buttons = due.map((item) => [{
        text: `✅ ${item.jam ? item.jam.split('-')[0].trim() + ' ' : ''}${String(item.kegiatan || '').slice(0, 30)}`,
        callback_data: `DONE_ROW_${item.row}`,
      }]);
      const lines = due.map((d) => `• *${escapeMd(d.jam || '')}* ${escapeMd(d.kegiatan)}`);
      result = await sendMsg(
        tokUtama,
        `⏰ *JADWAL SEKARANG (${timeWib()} WIB)*\n${lines.join('\n')}\n\nTekan tombol jika sudah dikerjakan:`,
        { replyMarkup: { inline_keyboard: buttons } }
      );
      // Ikut kirim ke Bot Khusus jika baris yang jatuh tempo adalah Olahraga atau Murojaah!
      const hasGym = due.some((d) => /olahraga|fitness|fitnes|gym/i.test(d.kegiatan));
      const hasMur = due.some((d) => /murojaah|murajaah/i.test(d.kegiatan));
      if (hasGym && tokOlahraga && tokOlahraga !== tokUtama) {
        await sendMsg(tokOlahraga, `🏋️ *Waktunya Olahraga (${timeWib()} WIB)*`, {
          replyMarkup: {
            inline_keyboard: [
              [{ text: '🏋️ Sudah Gym / Fitness', callback_data: 'GYM_DONE' }],
              [{ text: '🏃 Sudah Olahraga Ringan', callback_data: 'GYM_LIGHT' }],
            ],
          },
        });
      }
      if (hasMur && tokMurojaah && tokMurojaah !== tokUtama) {
        await sendMsg(tokMurojaah, `📖 *Waktunya Murojaah (${timeWib()} WIB)*`, {
          replyMarkup: { inline_keyboard: [[{ text: '✅ Selesai Murojaah', callback_data: 'MUR_DONE' }]] },
        });
      }
    } else {
      result = { ok: true, skipped: `Tidak ada jadwal baru jatuh tempo di ${timeWib()} WIB` };
    }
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
    const advice = await generateFullNasehatAI(snap, 'malam hari — evaluasi & pengingat tidur');
    result = await sendMsg(
      tokUtama,
      `${buildRekapFromSnapshot(snap)}\n\n🧠 *Evaluasi AI Malam:*\n${advice}`,
      { replyMarkup: mainReplyKeyboard() }
    );
  } else if (job === 'test_semua') {
    const reports = {};
    reports.utama = await sendMsg(tokUtama, `✅ *Tes Bot Utama OK* (${timeWib()} WIB)`, { replyMarkup: mainReplyKeyboard() });
    if (getBotToken('murojaah')) {
      reports.murojaah = await sendMsg(tokMurojaah, `📖 *Tes Bot Murojaah OK* (${timeWib()} WIB)`, {
        replyMarkup: { inline_keyboard: [[{ text: '✅ Selesai Murojaah', callback_data: 'MUR_DONE' }]] },
      });
    }
    if (getBotToken('olahraga')) {
      reports.olahraga = await sendMsg(tokOlahraga, `🏋️ *Tes Bot Fitness/Olahraga OK* (${timeWib()} WIB)`, {
        replyMarkup: { inline_keyboard: [[{ text: '🏋️ Sudah Gym / Fitness', callback_data: 'GYM_DONE' }]] },
      });
    }
    const allOk = Object.values(reports).every((r) => r?.ok);
    return res.status(allOk ? 200 : 500).json({ ok: allOk, job, reports });
  } else if (job === 'reset_harian') {
    if (!isSheetBridgeConfigured()) {
      return res.status(200).json({ ok: true, job, skipped: 'SHEETS_BRIDGE_URL belum diatur' });
    }
    const archived = await postSheetAction('reset_daily', {});
    if (archived.ok && tokUtama) {
      const a = archived.archived || {};
      await sendMsg(
        tokUtama,
        `🌙 *RESET 00:00 WIB SELESAI*\nArsip ke \`LOG_DAILY\`: *${a.hadir || 0}* HADIR • Mood *${a.moodScore || 0}* • HP *${a.hpMinutes || 0} mnt* • Wirid *${Number(a.wiridTotal || 0).toLocaleString('id-ID')}*\nStatus RUTINITAS sudah bersih untuk hari baru.`
      );
    }
    return res.status(archived.ok ? 200 : 502).json({ ok: Boolean(archived.ok), job, archived });
  } else {
    result = await sendMsg(
      tokUtama,
      `✅ *Tes Bot Telegram Vercel Berhasil!*\nWaktu: ${timeWib()} WIB (${snap.tanggal})\nSheet Bridge: *${snap.fromSheet ? 'TERHUBUNG' : 'Belum terhubung'}*\nTugas: *${snap.tugasCount}* • Ceramah: *${snap.ceramahCount}* • Kampus: *${snap.kampusCount}*`,
      { replyMarkup: mainReplyKeyboard() }
    );
  }

  return res.status(result.ok ? 200 : 500).json({
    ok: Boolean(result.ok),
    job,
    fromSheet: snap.fromSheet,
    result,
  });
}
