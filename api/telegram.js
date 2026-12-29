import { fetchSheetStatus, isSheetBridgeConfigured, postSheetAction } from './_lib/sheets.js';
import {
  answerCallback,
  askGeminiCoach,
  buildAgendaFromSnapshot,
  buildMenuKeyboardFromSnapshot,
  buildRekapFromSnapshot,
  escapeMd,
  generateFullNasehatAI,
  getBotToken,
  getDailyState,
  getEnv,
  getLiveSnapshot,
  isRedisConfigured,
  mainReplyKeyboard,
  removeButtonFromMessage,
  safeEqual,
  saveDailyState,
  sendMsg,
  timeWib,
} from './_lib/telegram.js';

export const config = {
  maxDuration: 20,
};

async function sendMenuUtama(token, prefixText = '') {
  const snap = await getLiveSnapshot();
  const rows = buildMenuKeyboardFromSnapshot(snap);
  const note = snap.fromSheet ? '' : '\n_(Info: isi SHEETS_BRIDGE_URL di Vercel agar daftar diambil langsung dari tab RUTINITAS.)_';
  const moodBadge = snap.moodScore > 0 ? `\n✨ Mood: *${snap.moodScore}* (${escapeMd(snap.moodStatus)})` : '';

  if (rows.length === 0) {
    return sendMsg(
      token,
      `${prefixText ? prefixText + '\n\n' : ''}🎉 *Semua rutinitas hari ini sudah HADIR!*\n${buildRekapFromSnapshot(snap)}${note}`,
      { replyMarkup: mainReplyKeyboard() }
    );
  }
  return sendMsg(
    token,
    `${prefixText ? prefixText + '\n\n' : ''}📋 *BELUM SELESAI (${snap.tanggal})* — ${snap.hadir}/${snap.total} HADIR${moodBadge}\nTekan tombol untuk menulis *HADIR* di tab RUTINITAS:${note}`,
    { replyMarkup: { inline_keyboard: rows } }
  );
}

async function handleBotUtama(update, token) {
  if (update.callback_query) {
    const cb = update.callback_query;
    const data = String(cb.data || '');
    const chatId = cb.message?.chat?.id;
    const msgId = cb.message?.message_id;
    await answerCallback(token, cb.id, '⚡ Tercatat di Sheet!');

    if (data === 'DONE_MINUM') {
      let total = 0;
      if (isSheetBridgeConfigured()) {
        const res = await postSheetAction('sync_minum', { amount: 1 });
        total = Number(res?.minum || 0);
      } else {
        const st = await getDailyState();
        st.minum = (st.minum || 0) + 1;
        total = st.minum;
        await saveDailyState(st);
      }
      if (total >= 10 && chatId && msgId) {
        await removeButtonFromMessage(token, chatId, msgId, cb.message?.reply_markup, data);
      }
      const msg = await askGeminiCoach('Minum Air Putih', 'HADIR', `Total hari ini ${total}/10 gelas.`);
      await sendMsg(token, `🚰 *Minum Tercatat:* *${total}/10* gelas.\n\n${msg}`, { replyMarkup: mainReplyKeyboard() });
      return;
    }

    if (data.startsWith('TUGAS_DONE_')) {
      const rowIndex = parseInt(data.replace('TUGAS_DONE_', ''), 10);
      if (chatId && msgId) {
        await removeButtonFromMessage(token, chatId, msgId, cb.message?.reply_markup, data);
      }
      const res = isSheetBridgeConfigured() ? await postSheetAction('complete_tugas', { rowIndex }) : null;
      const nama = res?.nama || `Tugas baris ${rowIndex}`;
      const ai = await askGeminiCoach(nama, 'HADIR', 'Satu beban tugas berkurang hari ini.');
      await sendMsg(token, `✅ *TUGAS SELESAI:* ${escapeMd(nama)}\n\n${ai}`, { replyMarkup: mainReplyKeyboard() });
      return;
    }

    if (data.startsWith('DONE_ROW_')) {
      const rowIndex = parseInt(data.replace('DONE_ROW_', ''), 10);
      if (chatId && msgId) {
        await removeButtonFromMessage(token, chatId, msgId, cb.message?.reply_markup, data);
      }
      let namaKegiatan = `Baris ${rowIndex}`;
      if (isSheetBridgeConfigured()) {
        const res = await postSheetAction('mark_row', { rowIndex, status: 'HADIR' });
        if (res?.nama) namaKegiatan = res.nama;
      } else {
        const st = await getDailyState();
        st.done[`row_${rowIndex}`] = true;
        await saveDailyState(st);
      }
      const ai = await askGeminiCoach(namaKegiatan, 'HADIR');
      await sendMsg(token, `✅ *${escapeMd(namaKegiatan)}* ➔ *HADIR*\n\n${ai}`, { replyMarkup: mainReplyKeyboard() });
    }
    return;
  }

  const text = String(update.message?.text || '').trim();
  const low = text.toLowerCase();
  if (!text) return;

  if (low === '/start' || low === '/menu' || low === 'cek' || text === '📋 BELUM SELESAI') {
    await sendMsg(token, 'Menu utama siap — pilih tombol cepat di bawah kapan saja:', { replyMarkup: mainReplyKeyboard() });
    await sendMenuUtama(token);
    return;
  }
  if (low === 'rekap' || low === '/rekap' || text === '📊 REKAP') {
    const snap = await getLiveSnapshot();
    await sendMsg(token, buildRekapFromSnapshot(snap), { replyMarkup: mainReplyKeyboard() });
    return;
  }
  if (low === '/nasehat' || low === 'nasehat' || low === 'ai' || text === '🧠 NASEHAT AI') {
    const snap = await getLiveSnapshot();
    const advice = await generateFullNasehatAI(snap, 'cek langsung dari Telegram');
    await sendMsg(token, `🧠 *NASEHAT AI (${timeWib()} WIB)*\n\n${advice}`, { replyMarkup: mainReplyKeyboard() });
    return;
  }
  if (low === '/agenda' || low === 'agenda' || low === 'tugas' || low === 'ceramah' || low === 'kampus' || text === '📌 AGENDA') {
    const snap = await getLiveSnapshot();
    const { text: agText, inlineButtons } = buildAgendaFromSnapshot(snap);
    await sendMsg(token, agText, inlineButtons.length ? { replyMarkup: { inline_keyboard: inlineButtons } } : { replyMarkup: mainReplyKeyboard() });
    return;
  }
  if (low === '/hp' || low === 'hp' || low === 'gadget' || text === '📱 CEK HP') {
    const snap = await getLiveSnapshot();
    const mins = snap.hpMinutes || 0;
    const statusLabel = mins >= 120 ? '🔴 OVERLIMIT' : (mins >= 60 ? '🟠 WASPADA' : '🟢 AMAN');
    const advice = await askGeminiCoach('Pembatasan HP', 'HP_WARN', `${mins} menit`);
    await sendMsg(token, `📱 *PEMBATASAN HP (${snap.tanggal})*\nPemakaian: *${mins} / 120 menit* (${statusLabel})\n\n${advice}`, { replyMarkup: mainReplyKeyboard() });
    return;
  }
  if (low === '/wirid' || low === 'wirid' || low === 'wiridan' || text === '📿 WIRID') {
    const snap = await getLiveSnapshot();
    await sendMsg(
      token,
      `📿 *WIRIDAN HARI INI*\nTotal tercatat di Sheet: *${Number(snap.wiridTotal || 0).toLocaleString('id-ID')} / 1.000*\n\nKirim angka (mis. \`100\`) untuk menambah langsung ke Sheet.`,
      { replyMarkup: mainReplyKeyboard() }
    );
    return;
  }
  if (low.includes('minum') || low === 'air') {
    let total = 0;
    if (isSheetBridgeConfigured()) {
      const res = await postSheetAction('sync_minum', { amount: 1 });
      total = Number(res?.minum || 0);
    } else {
      const st = await getDailyState();
      st.minum = (st.minum || 0) + 1;
      total = st.minum;
      await saveDailyState(st);
    }
    await sendMsg(token, `🚰 *Minum Tercatat:* *${total}/10* gelas.`, { replyMarkup: mainReplyKeyboard() });
    return;
  }
  if (low.includes('tafsir') || low.includes('baca')) {
    const res = isSheetBridgeConfigured() ? await postSheetAction('sync_tafsir', { summary: text.slice(0, 120) }) : null;
    const names = Array.isArray(res?.updated) && res.updated.length ? res.updated.map((u) => u.nama).join(', ') : 'MEMBACA';
    await sendMenuUtama(token, `📚 *Membaca / Tafsir ➔ HADIR* (${escapeMd(names)})`);
    return;
  }
  if (/^\d{1,5}$/.test(text)) {
    const n = parseInt(text, 10);
    const snap = await getLiveSnapshot();
    const base = snap.fromSheet ? (snap.wiridTotal || 0) : ((await getDailyState()).zikir || 0);
    const nextTotal = base + n;
    const st = await getDailyState();
    st.zikir = nextTotal;
    await saveDailyState(st);
    if (isSheetBridgeConfigured()) {
      await postSheetAction('sync_wiridan', { total: nextTotal, label: 'Telegram' });
    }
    await sendMsg(token, `📿 Wiridan/Zikir tercatat: *${nextTotal.toLocaleString('id-ID')}/1.000*${nextTotal >= 1000 ? ' ✅ Tuntas!' : ''}`, { replyMarkup: mainReplyKeyboard() });
    return;
  }
  await sendMenuUtama(token, 'Perintah aktif: `/menu`, `/rekap`, `/nasehat`, `/agenda`, `/hp`, `/wirid`, `minum`, `tafsir ...`, atau kirim angka wirid.');
}

async function handleBotMurojaah(update, token) {
  const utamaTok = getBotToken('utama');

  if (update.callback_query) {
    const cb = update.callback_query;
    await answerCallback(token, cb.id, '📖 Tercatat!');
    if (String(cb.data || '') === 'MUR_DONE') {
      const res = isSheetBridgeConfigured() ? await postSheetAction('sync_murojaah', { summary: 'Selesai dari Bot Murojaah' }) : null;
      const names = Array.isArray(res?.updated) && res.updated.length ? res.updated.map((u) => u.nama).join(', ') : 'semua baris MUROJAAH';
      const ai = await askGeminiCoach('Murojaah Al-Qur\'an', 'HADIR');
      await sendMsg(token, `📖 *Murojaah Tercatat ➔ HADIR*\nBaris tercentang: *${escapeMd(names)}*\n\n${ai}`);
      if (utamaTok && utamaTok !== token) {
        await sendMsg(utamaTok, `📖 *Sinkron Murojaah (${timeWib()} WIB)*\nHADIR: *${escapeMd(names)}*`);
      }
    }
    return;
  }

  const text = String(update.message?.text || '').trim();
  if (!text) return;
  const low = text.toLowerCase();
  if (low === '/start' || low === '/menu') {
    await sendMsg(token, '📖 *Bot Murojaah Aktif!*\nKirim catatan surah/juz atau tekan tombol (mencentang *semua baris MUROJAAH* di RUTINITAS):', {
      replyMarkup: {
        inline_keyboard: [[{ text: '✅ Selesai Murojaah Hari Ini', callback_data: 'MUR_DONE' }]],
      },
    });
    return;
  }

  // Jika pengguna menyebut "tafsir", masuk ke baris MEMBACA (terpisah dari MUROJAAH)
  if (low.includes('tafsir')) {
    const res = isSheetBridgeConfigured() ? await postSheetAction('sync_tafsir', { summary: text.slice(0, 140) }) : null;
    const names = Array.isArray(res?.updated) && res.updated.length ? res.updated.map((u) => u.nama).join(', ') : 'MEMBACA';
    await sendMsg(token, `📚 *Tafsir Tercatat ➔ HADIR* (${escapeMd(names)})`);
    return;
  }

  const res = isSheetBridgeConfigured() ? await postSheetAction('sync_murojaah', { summary: text.slice(0, 140) }) : null;
  const names = Array.isArray(res?.updated) && res.updated.length ? res.updated.map((u) => u.nama).join(', ') : 'semua baris MUROJAAH';
  const ai = await askGeminiCoach('Murojaah Al-Qur\'an', 'HADIR', `Catatan: ${text.slice(0, 120)}`);
  await sendMsg(token, `📖 *Tercatat:* ${escapeMd(text.slice(0, 120))}\n✅ Baris *HADIR*: *${escapeMd(names)}*\n\n${ai}`);
  if (utamaTok && utamaTok !== token) {
    await sendMsg(utamaTok, `📖 *Sinkron Murojaah:* ${escapeMd(text.slice(0, 120))} ➔ *${escapeMd(names)}*`);
  }
}

async function handleBotOlahraga(update, token) {
  const utamaTok = getBotToken('utama');

  if (update.callback_query) {
    const cb = update.callback_query;
    const data = String(cb.data || '');
    await answerCallback(token, cb.id, '🏋️ Tercatat!');
    if (data === 'GYM_DONE' || data === 'GYM_LIGHT') {
      const label = data === 'GYM_DONE' ? 'Gym / Fitness' : 'Olahraga Ringan';
      const res = isSheetBridgeConfigured() ? await postSheetAction('sync_olahraga', { detail: label }) : null;
      const names = Array.isArray(res?.updated) && res.updated.length ? res.updated.map((u) => u.nama).join(', ') : 'Olahraga';
      const ai = await askGeminiCoach(label, 'HADIR', 'Otomatis hilang dari /menu Bot Utama.');
      await sendMsg(token, `🏋️ *${label} ➔ HADIR*\n✅ Baris: *${escapeMd(names)}*\n\n${ai}`);
      if (utamaTok && utamaTok !== token) {
        await sendMsg(utamaTok, `🏋️ *Sinkron Olahraga:* ${label} ➔ *${escapeMd(names)}*`);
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
    await sendMsg(token, '🏋️ *Bot Olahraga Aktif!*\nPilih status latihan hari ini (otomatis sinkron ke tab RUTINITAS):', {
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
  if (/^(1|sudah|done)$/.test(low) || /(gym|fitnes|fitness|workout|lari|senam)/.test(low)) {
    const res = isSheetBridgeConfigured() ? await postSheetAction('sync_olahraga', { detail: text.slice(0, 80) }) : null;
    const names = Array.isArray(res?.updated) && res.updated.length ? res.updated.map((u) => u.nama).join(', ') : 'Olahraga';
    const ai = await askGeminiCoach('Olahraga / Gym', 'HADIR');
    await sendMsg(token, `🏋️ *Olahraga ➔ HADIR*\n✅ Baris: *${escapeMd(names)}*\n\n${ai}`);
    if (utamaTok && utamaTok !== token) {
      await sendMsg(utamaTok, `🏋️ *Sinkron Olahraga:* ${escapeMd(text.slice(0, 80))} ➔ *${escapeMd(names)}*`);
    }
  } else {
    const ai = await askGeminiCoach('Olahraga / Gym', 'GHOIB');
    await sendMsg(token, `⚠️ *Belum Olahraga*\n${ai}`);
  }
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const check = String(req.query?.check || new URL(req.url || '/', 'http://localhost').searchParams.get('check') || '') === '1';
    let sheetStatus = undefined;
    if (check && isSheetBridgeConfigured()) {
      const s = await fetchSheetStatus();
      sheetStatus = {
        ok: Boolean(s.ok),
        error: s.error || null,
        total: s.total ?? null,
        hadir: s.hadir ?? null,
        moodScore: s.moodScore ?? null,
        tugasCount: s.tugasCount ?? null,
        ceramahCount: s.ceramahCount ?? null,
        kampusCount: s.kampusCount ?? null,
      };
    }
    return res.status(200).json({
      ok: true,
      service: 'Telegram Webhook Vercel (Live Sheet Opsi B)',
      configured: {
        utama: Boolean(getBotToken('utama')),
        murojaah: Boolean(getBotToken('murojaah')),
        olahraga: Boolean(getBotToken('olahraga')),
        chatId: Boolean(getEnv('TELEGRAM_CHAT_ID')),
        sheetsBridge: isSheetBridgeConfigured(),
        redis: isRedisConfigured(),
      },
      ...(sheetStatus ? { sheetStatus } : {}),
    });
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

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
