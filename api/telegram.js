import {
  answerCallback,
  askGeminiCoach,
  buildMenuKeyboard,
  buildRekapText,
  escapeMd,
  getBotToken,
  getDailyState,
  getEnv,
  getRoutineItems,
  isRedisConfigured,
  safeEqual,
  saveDailyState,
  sendMsg,
  timeWib,
} from './_lib/telegram.js';

export const config = {
  maxDuration: 20,
};

async function sendMenuUtama(token, state, prefixText = '') {
  const rows = buildMenuKeyboard(state);
  const note = isRedisConfigured() ? '' : '\n_(Info: tambahkan Upstash Redis di Vercel agar status centang tersimpan antar pesan.)_';
  if (rows.length === 0) {
    return sendMsg(token, `${prefixText ? prefixText + '\n\n' : ''}🎉 *Semua rutinitas hari ini sudah tuntas!*\n${buildRekapText(state)}${note}`);
  }
  return sendMsg(
    token,
    `${prefixText ? prefixText + '\n\n' : ''}📋 *DAFTAR BELUM SELESAI (${state.tanggal})*\nTekan tombol di bawah saat sudah dikerjakan:${note}`,
    { replyMarkup: { inline_keyboard: rows } }
  );
}

async function handleBotUtama(update, token) {
  const state = await getDailyState();
  const items = getRoutineItems();

  if (update.callback_query) {
    const cb = update.callback_query;
    const data = String(cb.data || '');
    await answerCallback(token, cb.id, '⚡ Tercatat!');

    if (data === 'DONE_MINUM') {
      state.minum = (state.minum || 0) + 1;
      await saveDailyState(state);
      const msg = await askGeminiCoach('Minum Air Putih', 'HADIR', `Total hari ini ${state.minum}/10 gelas.`);
      await sendMsg(token, `🚰 *Minum Tercatat:* *${state.minum}/10* gelas.\n\n${msg}`);
      return;
    }
    if (data.startsWith('DONE_')) {
      const id = data.slice(5).toLowerCase();
      const found = items.find((x) => x.id === id);
      if (found) {
        state.done[id] = true;
        if (id === 'zikir') state.zikir = Math.max(state.zikir || 0, 1000);
        await saveDailyState(state);
        const ai = await askGeminiCoach(found.nama, 'HADIR');
        await sendMenuUtama(token, state, `✅ *${escapeMd(found.nama)}* ➔ *HADIR*\n\n${ai}`);
      }
    }
    return;
  }

  const text = String(update.message?.text || '').trim();
  const low = text.toLowerCase();
  if (!text) return;

  if (low === '/start' || low === '/menu' || low === 'cek' || text === '📋 BELUM SELESAI') {
    await sendMenuUtama(token, state);
    return;
  }
  if (low === 'rekap' || low === '/rekap' || text === '📊 REKAP') {
    await sendMsg(token, buildRekapText(state));
    return;
  }
  if (low.includes('minum') || low === 'air') {
    state.minum = (state.minum || 0) + 1;
    await saveDailyState(state);
    await sendMsg(token, `🚰 *Minum Tercatat:* *${state.minum}/10* gelas.`);
    return;
  }
  if (low.includes('tafsir') || low.includes('baca')) {
    state.done.membaca = true;
    state.membacaDetail = text.slice(0, 120);
    await saveDailyState(state);
    await sendMenuUtama(token, state, `📚 *Membaca / Tafsir ➔ HADIR*`);
    return;
  }
  if (/^\d{1,5}$/.test(text)) {
    const n = parseInt(text, 10);
    state.zikir = (state.zikir || 0) + n;
    if (state.zikir >= 1000) state.done.zikir = true;
    await saveDailyState(state);
    await sendMsg(token, `📿 Zikir tercatat: *${state.zikir}/1000*${state.done.zikir ? ' ✅ Tuntas!' : ''}`);
    return;
  }
  await sendMenuUtama(token, state, `Perintah aktif: \`/menu\`, \`/rekap\`, \`minum\`, \`tafsir ...\`, atau kirim angka zikir.`);
}

async function handleBotMurojaah(update, token) {
  const state = await getDailyState();
  const utamaTok = getBotToken('utama');

  if (update.callback_query) {
    const cb = update.callback_query;
    const data = String(cb.data || '');
    await answerCallback(token, cb.id, '📖 Tercatat!');
    if (data === 'MUR_DONE') {
      state.done.murojaah = true;
      state.done.membaca = true;
      await saveDailyState(state);
      const ai = await askGeminiCoach('Murojaah Al-Qur\'an', 'HADIR');
      await sendMsg(token, `📖 *Murojaah Tercatat ➔ HADIR*\nOtomatis sinkron ke /menu Bot Utama.\n\n${ai}`);
      if (utamaTok) await sendMsg(utamaTok, `📖 *Sinkron Murojaah (${timeWib()} WIB)*\nStatus Murojaah & Membaca otomatis *HADIR*.`);
    }
    return;
  }

  const text = String(update.message?.text || '').trim();
  if (!text) return;
  const low = text.toLowerCase();
  if (low === '/start' || low === '/menu') {
    await sendMsg(token, '📖 *Bot Murojaah Aktif!*\nKirim catatan surah/ayat/juz atau tekan tombol di bawah:', {
      replyMarkup: {
        inline_keyboard: [[{ text: '✅ Selesai Murojaah Hari Ini', callback_data: 'MUR_DONE' }]],
      },
    });
    return;
  }

  state.done.murojaah = true;
  state.done.membaca = true;
  state.murojaahLog.push({ jam: timeWib(), note: text.slice(0, 140) });
  await saveDailyState(state);
  const ai = await askGeminiCoach('Murojaah Al-Qur\'an', 'HADIR', `Catatan: ${text.slice(0, 120)}`);
  await sendMsg(token, `📖 *Tercatat:* ${escapeMd(text.slice(0, 120))}\n✅ Sinkron ke /menu Bot Utama.\n\n${ai}`);
  if (utamaTok && utamaTok !== token) {
    await sendMsg(utamaTok, `📖 *Sinkron Murojaah:* ${escapeMd(text.slice(0, 120))}`);
  }
}

async function handleBotOlahraga(update, token) {
  const state = await getDailyState();
  const utamaTok = getBotToken('utama');

  if (update.callback_query) {
    const cb = update.callback_query;
    const data = String(cb.data || '');
    await answerCallback(token, cb.id, '🏋️ Tercatat!');
    if (data === 'GYM_DONE' || data === 'GYM_LIGHT') {
      const label = data === 'GYM_DONE' ? 'Gym / Fitness' : 'Olahraga Ringan';
      state.done.olahraga = true;
      state.olahragaDetail = label;
      await saveDailyState(state);
      const ai = await askGeminiCoach(label, 'HADIR', 'Otomatis hilang dari /menu Bot Utama.');
      await sendMsg(token, `🏋️ *${label} ➔ HADIR*\n✅ Otomatis hilang dari /menu Bot Utama.\n\n${ai}`);
      if (utamaTok && utamaTok !== token) {
        await sendMsg(utamaTok, `🏋️ *Sinkron Olahraga:* ${label} ➔ *HADIR*`);
      }
    } else if (data === 'GYM_SKIP') {
      const ai = await askGeminiCoach('Gym / Fitness', 'GHOIB', 'Pengguna menunda latihan hari ini.');
      await sendMsg(token, `⏳ *Belum Olahraga*\n${ai}`);
    }
    return;
  }

  const text = String(update.message?.text || '').trim();
  const low = text.toLowerCase();
  if (!text) return;
  if (low === '/start' || low === '/menu') {
    await sendMsg(token, '🏋️ *Bot Olahraga Aktif!*\nPilih status latihan hari ini (otomatis sinkron ke `/menu` utama):', {
      replyMarkup: {
        inline_keyboard: [
          [{ text: '🏋️ Sudah Gym / Fitness', callback_data: 'GYM_DONE' }],
          [{ text: '🏃 Sudah Olahraga Ringan', callback_data: 'GYM_LIGHT' }],
          [{ text: '⏭️ Belum / Nanti', callback_data: 'GYM_SKIP' }],
        ],
      },
    });
    return;
  }
  if (/^(1|sudah|done)$/.test(low) || /(gym|fitnes|workout|lari|senam)/.test(low)) {
    state.done.olahraga = true;
    state.olahragaDetail = text.slice(0, 80);
    await saveDailyState(state);
    const ai = await askGeminiCoach('Olahraga / Gym', 'HADIR');
    await sendMsg(token, `🏋️ *Olahraga ➔ HADIR*\n✅ Sinkron ke /menu Bot Utama.\n\n${ai}`);
    if (utamaTok && utamaTok !== token) {
      await sendMsg(utamaTok, `🏋️ *Sinkron Olahraga:* ${escapeMd(text.slice(0, 80))} ➔ *HADIR*`);
    }
  } else {
    const ai = await askGeminiCoach('Olahraga / Gym', 'GHOIB');
    await sendMsg(token, `⚠️ *Belum Olahraga*\n${ai}`);
  }
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      service: 'Telegram Webhook Vercel',
      configured: {
        utama: Boolean(getBotToken('utama')),
        murojaah: Boolean(getBotToken('murojaah')),
        olahraga: Boolean(getBotToken('olahraga')),
        chatId: Boolean(getEnv('TELEGRAM_CHAT_ID')),
        redis: isRedisConfigured(),
      },
    });
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  // Optional webhook secret header validation (recommended!)
  const webhookSecret = getEnv('TELEGRAM_WEBHOOK_SECRET');
  if (webhookSecret) {
    const provided = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    if (!safeEqual(provided, webhookSecret)) {
      return res.status(401).json({ ok: false, error: 'Invalid webhook secret' });
    }
  }

  let update = {};
  if (typeof req.body === 'string') {
    try {
      update = JSON.parse(req.body || '{}') || {};
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid JSON body' });
    }
  } else if (req.body && typeof req.body === 'object') {
    update = req.body;
  }
  const allowedChatId = getEnv('TELEGRAM_CHAT_ID');
  const incomingChatId = String(
    update.message?.chat?.id ?? update.callback_query?.message?.chat?.id ?? ''
  );
  if (allowedChatId && incomingChatId && incomingChatId !== allowedChatId) {
    return res.status(200).json({ ok: true, ignored: true });
  }

  const botKey = String(req.query?.bot || new URL(req.url || '/', 'http://localhost').searchParams.get('bot') || 'utama').toLowerCase();
  const token = getBotToken(botKey);
  if (!token) {
    return res.status(503).json({ ok: false, error: `Token bot '${botKey}' belum diatur di Vercel.` });
  }

  try {
    if (botKey === 'murojaah') await handleBotMurojaah(update, token);
    else if (botKey === 'olahraga') await handleBotOlahraga(update, token);
    else await handleBotUtama(update, token);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(200).json({ ok: false, error: String(err?.message || err) });
  }
}
