import {
  FITNESS_PLANS,
  formatFitnessGuideTelegram,
  resolveEffectiveFitnessPlan,
  sanitizeFitnessConfig,
} from './_lib/fitness-plan.js';
import { fetchSheetStatus, isSheetBridgeConfigured, postSheetAction } from './_lib/sheets.js';
import {
  answerCallback,
  askGeminiCoach,
  buildAgendaFromSnapshot,
  buildExecutiveRadarCard,
  buildMenuKeyboardFromSnapshot,
  buildMurojaahKeyboard,
  buildOlahragaKeyboard,
  buildRekapFromSnapshot,
  clearPendingInputMode,
  escapeMd,
  generateFullNasehatAI,
  getAppBaseUrl,
  getBotToken,
  getDailyState,
  getEnv,
  getFitnessConfig,
  getFitnessSession,
  getLiveSnapshot,
  getPendingInputMode,
  getPendingMurojaahRows,
  getRamadanOverride,
  isRamadanNow,
  isRedisConfigured,
  mainReplyKeyboard,
  parseAgendaLines,
  removeButtonFromMessage,
  safeEqual,
  saveDailyState,
  saveFitnessSession,
  sendMsg,
  setPendingInputMode,
  setRamadanOverride,
  tgCall,
  timeWib,
  todayWib,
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

async function sendAgendaInputPrompt(token, target, chatId) {
  await setPendingInputMode(chatId, target);
  if (target === 'kampus') {
    return sendMsg(
      token,
      [
        '🎓 *TAMBAH AGENDA KAMPUS*',
        'Balas pesan ini (atau langsung ketik pesan berikutnya — boleh banyak baris):',
        '',
        '• `Rapat prodi besok 09:00 | Ruang Dekan`',
        '• `Mengajar Fiqih 02/01 08:00 | Gedung D`',
        '• `Bimbingan skripsi 13:30`',
        '',
        '_Tanggal opsional: `besok`, `lusa`, `senin`, `02/01`, atau `2027-01-02`. Ketik /batal untuk batal._',
      ].join('\n'),
      { replyMarkup: { force_reply: true, input_field_placeholder: 'Contoh: Rapat prodi besok 09:00 | Ruang Dekan' } }
    );
  }
  if (target === 'ceramah') {
    return sendMsg(
      token,
      [
        '🎤 *TAMBAH JADWAL CERAMAH*',
        'Balas pesan ini (atau langsung ketik pesan berikutnya — boleh banyak baris):',
        '',
        '• `Maulid Nabi besok ba\'da isya | Masjid Al-Ikhlas`',
        '• `Khutbah Jumat 08/01 11:45 | Masjid Raya`',
        '• `Kajian Subuh 10/01 05:00 | Mushola Nur 081234567890`',
        '',
        '_Tanggal, jam, `| Tempat`, & No HP opsional. Ketik /batal untuk batal._',
      ].join('\n'),
      { replyMarkup: { force_reply: true, input_field_placeholder: 'Contoh: Kajian besok 19:30 | Masjid Al-Ikhlas' } }
    );
  }
  return sendMsg(
    token,
    [
      '📝 *TAMBAH TUGAS BARU*',
      'Balas pesan ini (atau langsung ketik pesan berikutnya — boleh banyak baris):',
      '',
      '• `Bayar tagihan listrik`',
      '• `Revisi artikel jurnal 05/01`',
      '• `Beli perlengkapan kantor`',
      '',
      '_Deadline opsional (`besok`, `05/01`, atau `2027-01-05`). Ketik /batal untuk batal._',
    ].join('\n'),
    { replyMarkup: { force_reply: true, input_field_placeholder: 'Tulis tugas baru...' } }
  );
}

async function saveParsedAgendaItems(token, items, labelOverride = '') {
  const savedLines = [];
  let okCount = 0;
  let errNote = '';
  for (const item of items.slice(0, 10)) {
    const resp = isSheetBridgeConfigured()
      ? await postSheetAction('add_agenda_item', item)
      : { ok: false, sheet: item.target.toUpperCase(), error: 'SHEETS_BRIDGE_URL belum diatur.' };
    if (resp?.ok) okCount++;
    else if (!errNote && resp?.error) errNote = String(resp.error);
    const tabName = resp?.sheet || item.target.toUpperCase();
    const meta = [
      item.tanggal,
      item.jam,
      item.tempat ? `📍 ${item.tempat}` : '',
      item.noHp ? `📞 ${item.noHp}` : '',
    ].filter(Boolean).join(' • ');
    savedLines.push(`${resp?.ok ? '✅' : '⚠️'} *[${escapeMd(tabName)}]* ${escapeMd(item.title)}${meta ? `\n   _${escapeMd(meta)}_` : ''}`);
  }
  const heading = labelOverride
    ? `${labelOverride} (${okCount}/${items.length})`
    : `📝 *${okCount}/${items.length} Agenda Tersimpan ke Sheet:*`;
  const failLine = errNote ? `\n\n⚠️ _Kendala: ${escapeMd(errNote.slice(0, 160))}_` : '';
  return sendMsg(
    token,
    `${heading}\n\n${savedLines.join('\n')}${failLine}\n\n_Otomatis terhubung ke 📌 AGENDA & web tracker._`,
    {
      replyMarkup: {
        inline_keyboard: [
          [
            { text: '📝 + Tugas', callback_data: 'ADD_TUGAS' },
            { text: '🎓 + Kampus', callback_data: 'ADD_KAMPUS' },
            { text: '🎤 + Ceramah', callback_data: 'ADD_CERAMAH' },
          ],
          [{ text: '📌 Lihat Agenda', callback_data: 'OPEN_AGENDA' }],
        ],
      },
    }
  );
}

async function handleBotUtama(update, token) {
  if (update.callback_query) {
    const cb = update.callback_query;
    const data = String(cb.data || '');
    const chatId = cb.message?.chat?.id;
    const msgId = cb.message?.message_id;
    const isPromptBtn = data === 'ADD_TUGAS' || data === 'ADD_KAMPUS' || data === 'ADD_CERAMAH';
    await answerCallback(token, cb.id, isPromptBtn ? '✍️ Silakan ketik data baru...' : '⚡ Tercatat di Sheet!');

    if (data === 'OPEN_MENU') {
      await clearPendingInputMode(chatId);
      await sendMenuUtama(token);
      return;
    }

    if (data === 'OPEN_AGENDA') {
      await clearPendingInputMode(chatId);
      const snap = await getLiveSnapshot();
      const { text: agText, inlineButtons } = buildAgendaFromSnapshot(snap);
      await sendMsg(token, agText, { replyMarkup: { inline_keyboard: inlineButtons } });
      return;
    }

    if (data === 'ADD_TUGAS' || data === 'ADD_KAMPUS' || data === 'ADD_CERAMAH') {
      const target = data === 'ADD_KAMPUS' ? 'kampus' : (data === 'ADD_CERAMAH' ? 'ceramah' : 'tugas');
      await sendAgendaInputPrompt(token, target, chatId);
      return;
    }

    if (data === 'DONE_MINUM' || data === 'DONE_MINUM_2') {
      const amt = data === 'DONE_MINUM_2' ? 2 : 1;
      let total = 0;
      if (isSheetBridgeConfigured()) {
        const res = await postSheetAction('sync_minum', { amount: amt });
        total = Number(res?.minum || 0);
      } else {
        const st = await getDailyState();
        st.minum = (st.minum || 0) + amt;
        total = st.minum;
        await saveDailyState(st);
      }
      if (total >= 10 && chatId && msgId) {
        await removeButtonFromMessage(token, chatId, msgId, cb.message?.reply_markup, data);
      }
      const msg = await askGeminiCoach('Minum Air Putih', 'HADIR', `Total hari ini ${total}/10 gelas (+${amt}).`);
      await sendMsg(token, `🚰 *Minum +${amt} Tercatat:* *${total}/10* gelas.\n\n${msg}`, { replyMarkup: mainReplyKeyboard() });
      return;
    }

    if (data === 'WIRID_1000_ALL') {
      if (chatId && msgId) {
        await removeButtonFromMessage(token, chatId, msgId, cb.message?.reply_markup, data);
      }
      const st = await getDailyState();
      st.wiridIstighfar = Math.max(st.wiridIstighfar || 0, 1000);
      st.wiridSholawat = Math.max(st.wiridSholawat || 0, 1000);
      st.zikir = Math.max(st.zikir || 0, 1000);
      st.done.wirid = true;
      await saveDailyState(st);
      if (isSheetBridgeConfigured()) {
        await postSheetAction('sync_wiridan', {
          istighfar: 1000,
          sholawat: 1000,
          total: 1000,
          bothComplete: true,
          label: 'Telegram Cincin',
        });
      }
      const ai = await askGeminiCoach('Wiridan Cincin (Istighfar & Sholawat 1.000)', 'HADIR', 'Keduanya otomatis tertulis 1.000 di web & ZIKIR HARIAN ➔ HADIR.');
      await sendMsg(
        token,
        `📿 *Wiridan Cincin Tercatat!*\n• Istighfar: *1.000 / 1.000*\n• Sholawat: *1.000 / 1.000*\n✅ *ZIKIR HARIAN ➔ HADIR* (web otomatis ikut terisi saat dibuka)\n\n${ai}`,
        { replyMarkup: mainReplyKeyboard() }
      );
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

    if (data === 'RAM_AUTO' || data === 'RAM_ON' || data === 'RAM_OFF') {
      const mode = data === 'RAM_ON' ? 'on' : data === 'RAM_OFF' ? 'off' : 'auto';
      await setRamadanOverride(mode);
      const ram = await isRamadanNow();
      const label = ram.active
        ? '🌙 *Mode Ramadan AKTIF* — pengingat minum otomatis dialihkan ke *18:10–04:10 WIB* (10 gelas).'
        : '☀️ *Mode Normal AKTIF* — pengingat minum dijadwalkan *06:00–17:15 WIB* (10 gelas).';
      await sendMsg(token, `${label}\nSumber: \`${mode.toUpperCase()}\``, { replyMarkup: mainReplyKeyboard() });
      return;
    }

    if (data.startsWith('DONE_ROW_')) {
      const rowIndex = parseInt(data.replace('DONE_ROW_', ''), 10);
      if (chatId && msgId) {
        await removeButtonFromMessage(token, chatId, msgId, cb.message?.reply_markup, data);
      }
      let namaKegiatan = `Baris ${rowIndex}`;
      let wiridAuto = false;
      if (isSheetBridgeConfigured()) {
        const res = await postSheetAction('mark_row', { rowIndex, status: 'HADIR' });
        if (res?.nama) namaKegiatan = res.nama;
        wiridAuto = Boolean(res?.wiridAutoFilled);
      } else {
        const st = await getDailyState();
        st.done[`row_${rowIndex}`] = true;
        await saveDailyState(st);
      }
      if (wiridAuto || /(zikir|dzikir|wirid|istighfar|sholawat)/i.test(namaKegiatan)) {
        const st = await getDailyState();
        st.wiridIstighfar = Math.max(st.wiridIstighfar || 0, 1000);
        st.wiridSholawat = Math.max(st.wiridSholawat || 0, 1000);
        st.zikir = Math.max(st.zikir || 0, 1000);
        st.done.wirid = true;
        await saveDailyState(st);
        const ai = await askGeminiCoach(namaKegiatan, 'HADIR', 'Istighfar 1.000 & Sholawat 1.000 otomatis disinkronkan ke web.');
        await sendMsg(
          token,
          `✅ *${escapeMd(namaKegiatan)}* ➔ *HADIR*\n📿 *Sinkron Wiridan Cincin:* Istighfar *1.000* & Sholawat *1.000* otomatis terisi di menu Wiridan web!\n\n${ai}`,
          { replyMarkup: mainReplyKeyboard() }
        );
        return;
      }
      const ai = await askGeminiCoach(namaKegiatan, 'HADIR');
      await sendMsg(token, `✅ *${escapeMd(namaKegiatan)}* ➔ *HADIR*\n\n${ai}`, { replyMarkup: mainReplyKeyboard() });
    }
    return;
  }

  const text = String(update.message?.text || '').trim();
  const chatId = update.message?.chat?.id;
  const low = text.toLowerCase();
  if (!text) return;

  if (low === '/batal' || low === 'batal' || low === '/cancel') {
    await clearPendingInputMode(chatId);
    await sendMsg(token, '👌 Input dibatalkan.', { replyMarkup: mainReplyKeyboard() });
    return;
  }

  if (text === '📝 + TUGAS' || low === '/tambah_tugas' || low === '+tugas' || low === 'tambah tugas') {
    await sendAgendaInputPrompt(token, 'tugas', chatId);
    return;
  }
  if (text === '🎓 + KAMPUS' || low === '/tambah_kampus' || low === '+kampus' || low === 'tambah kampus') {
    await sendAgendaInputPrompt(token, 'kampus', chatId);
    return;
  }
  if (text === '🎤 + CERAMAH' || low === '/tambah_ceramah' || low === '+ceramah' || low === 'tambah ceramah') {
    await sendAgendaInputPrompt(token, 'ceramah', chatId);
    return;
  }

  if (low === '/start' || low === '/menu' || low === 'cek' || text === '📋 BELUM SELESAI' || text === '📋 Cek') {
    await clearPendingInputMode(chatId);
    await sendMsg(token, 'Menu utama aktif (1 baris permanen di bawah):', { replyMarkup: mainReplyKeyboard() });
    await sendMenuUtama(token);
    return;
  }
  if (low === 'rekap' || low === '/rekap' || text === '📊 REKAP' || text === '📊 Rekap') {
    await clearPendingInputMode(chatId);
    const snap = await getLiveSnapshot();
    await sendMsg(token, buildRekapFromSnapshot(snap), { replyMarkup: mainReplyKeyboard() });
    return;
  }
  if (low === '/nasehat' || low === 'nasehat' || low === 'ai' || text === '🧠 NASEHAT AI' || text === '🧠 AI') {
    await clearPendingInputMode(chatId);
    const snap = await getLiveSnapshot();
    const nasehat = await generateFullNasehatAI(snap, 'refleksi menyeluruh');
    await sendMsg(token, `🧠 *MENTOR & NASEHAT AI (${timeWib()} WIB)*\n━━━━━━━━━━━━━━━━━━\n${nasehat}`, { replyMarkup: mainReplyKeyboard() });
    return;
  }
  if (low === '/agenda' || low === 'agenda' || low === 'tugas' || low === 'ceramah' || low === 'kampus' || text === '📌 AGENDA' || text === '📌 Agenda') {
    await clearPendingInputMode(chatId);
    const snap = await getLiveSnapshot();
    const { text: agText, inlineButtons } = buildAgendaFromSnapshot(snap);
    await sendMsg(token, agText, { replyMarkup: { inline_keyboard: inlineButtons } });
    return;
  }
  if (low === '/hp' || low === 'hp' || low === 'gadget' || text === '📱 CEK HP' || text === '📱 HP') {
    await clearPendingInputMode(chatId);
    const snap = await getLiveSnapshot();
    const mins = snap.hpMinutes || 0;
    const statusLabel = mins >= 120 ? '🔴 OVERLIMIT' : (mins >= 60 ? '🟠 WASPADA' : '🟢 AMAN');
    const advice = await askGeminiCoach('Pembatasan HP', 'HP_WARN', `${mins} menit`);
    await sendMsg(token, `📱 *PEMBATASAN HP (${snap.tanggal})*\nPemakaian: *${mins} / 120 menit* (${statusLabel})\n\n${advice}`, { replyMarkup: mainReplyKeyboard() });
    return;
  }
  if (low === '/wirid' || low === 'wirid' || low === 'wiridan' || text === '📿 WIRID' || text === '📿 Wirid') {
    await clearPendingInputMode(chatId);
    const snap = await getLiveSnapshot();
    const ist = Math.max(snap.wiridIstighfar || 0, snap.zikirDone ? 1000 : 0);
    const sho = Math.max(snap.wiridSholawat || 0, snap.zikirDone ? 1000 : 0);
    await sendMsg(
      token,
      `📿 *WIRIDAN HARI INI*\n• Istighfar: *${ist.toLocaleString('id-ID')} / 1.000*\n• Sholawat: *${sho.toLocaleString('id-ID')} / 1.000*\n\nPakai wiridan cincin? Tekan tombol di bawah agar **web & RUTINITAS** otomatis tertulis *1.000* keduanya, atau kirim angka (mis. \`100\` / \`1000\`):`,
      {
        replyMarkup: {
          inline_keyboard: [[{ text: '📿 Selesai Cincin: 1.000 Istighfar & Sholawat', callback_data: 'WIRID_1000_ALL' }]],
        },
      }
    );
    return;
  }
  if (low === '/ramadan' || low === 'ramadan' || low === 'romadhon' || low === 'puasa') {
    await clearPendingInputMode(chatId);
    const ram = await isRamadanNow();
    const override = await getRamadanOverride();
    const statusTxt = ram.active
      ? '🌙 *AKTIF* (Minum 10 gelas dialihkan ke malam: *18:10–04:10 WIB*)'
      : '☀️ *NON-AKTIF* (Minum 10 gelas siang hari: *06:00–17:15 WIB*)';
    await sendMsg(
      token,
      `🌙 *Pengaturan Pengingat Minum Ramadan*\nStatus saat ini: ${statusTxt}\nMode pilihan: \`${override.toUpperCase()}\`\n\nPilih mode (berguna bila ada beda hilal ±1 hari):`,
      {
        replyMarkup: {
          inline_keyboard: [
            [{ text: '🔄 Otomatis Kalender Hijriah', callback_data: 'RAM_AUTO' }],
            [{ text: '🌙 Paksa Mode Ramadan', callback_data: 'RAM_ON' }],
            [{ text: '☀️ Paksa Mode Normal', callback_data: 'RAM_OFF' }],
          ],
        },
      }
    );
    return;
  }
  // Perintah manual /besok untuk memunculkan form isian agenda besok kapan saja
  if (low === '/besok' || low === 'besok') {
    await setPendingInputMode(chatId, 'besok');
    await sendMsg(
      token,
      [
        `🌙 *TULIS AGENDA BESOK*`,
        `Apa agenda yang ingin kamu lakukan besok?`,
        '',
        `Balas pesan ini (boleh banyak baris sekaligus):`,
        `• *TUGAS* (tanpa tanggal): \`Bayar tagihan listrik\``,
        `• *CERAMAH*: \`Ceramah ba'da isya | Masjid Al-Ikhlas\``,
        `• *KAMPUS*: \`Rapat prodi 09:00 | Ruang Dekan\``,
        '',
        `_Tanggal opsional: \`besok\`, \`lusa\`, \`senin\`, \`02/01\`, atau \`2027-01-02\`. Ketik /batal untuk batal._`,
      ].join('\n'),
      { replyMarkup: { force_reply: true, input_field_placeholder: 'Tulis agenda besok...' } }
    );
    return;
  }

  // Tangkap balasan dari tombol + TUGAS / + KAMPUS / + CERAMAH, pertanyaan malam 20:00 WIB,
  // mode pending Redis, atau pesan berawalan tugas:/ceramah:/kampus:/agenda:/besok:
  // (Dijalankan SEBELUM shortcut kata kunci 'minum'/'baca'/'tafsir'/'english' agar isi tugas tidak salah masuk!)
  const replyTxt = String(update.message?.reply_to_message?.text || '');
  let replyTarget = '';
  if (/TAMBAH TUGAS BARU/i.test(replyTxt)) replyTarget = 'tugas';
  else if (/TAMBAH AGENDA KAMPUS/i.test(replyTxt)) replyTarget = 'kampus';
  else if (/TAMBAH JADWAL CERAMAH/i.test(replyTxt)) replyTarget = 'ceramah';
  else if (/agenda yang ingin kamu lakukan|AGENDA BESOK|TULIS AGENDA BESOK/i.test(replyTxt)) replyTarget = 'besok';

  const pendingMode = replyTarget ? '' : await getPendingInputMode(chatId);
  const activeTarget = replyTarget || pendingMode;
  const hasAgendaPrefix = /^(agenda|besok|tugas|ceramah|dakwah|kajian|kampus|kuliah|kerja|kerjaan)\s*[:\-]/i.test(text);

  if (activeTarget || hasAgendaPrefix) {
    if (activeTarget) await clearPendingInputMode(chatId);
    const isBesok = activeTarget === 'besok';
    const forcedDefault = (activeTarget === 'tugas' || activeTarget === 'kampus' || activeTarget === 'ceramah')
      ? activeTarget
      : null;
    const items = parseAgendaLines(text, isBesok, forcedDefault);
    if (items.length === 0) {
      await sendMsg(
        token,
        'Format belum terbaca. Contoh: `Rapat prodi besok 09:00 | Ruang Dekan` atau `Bayar tagihan listrik`.',
        { replyMarkup: mainReplyKeyboard() }
      );
      return;
    }
    const labelMap = {
      tugas: '📝 *Tugas Baru Tersimpan ke Sheet:*',
      kampus: '🎓 *Agenda Kampus Tersimpan ke Sheet:*',
      ceramah: '🎤 *Jadwal Ceramah Tersimpan ke Sheet:*',
    };
    await saveParsedAgendaItems(token, items, forcedDefault ? labelMap[forcedDefault] : '');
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
  if (low.includes('english') || low.includes('inggris')) {
    const res = isSheetBridgeConfigured() ? await postSheetAction('sync_english', { summary: text.slice(0, 120) }) : null;
    const names = Array.isArray(res?.updated) && res.updated.length ? res.updated.map((u) => u.nama).join(', ') : 'ENGLISH';
    await sendMenuUtama(token, `🇬🇧 *Bahasa Inggris ➔ HADIR* (${escapeMd(names)})`);
    return;
  }
  if (/^\d{1,5}$/.test(text)) {
    const n = parseInt(text, 10);
    const snap = await getLiveSnapshot();
    const st = await getDailyState();
    const base = snap.fromSheet ? (snap.wiridTotal || 0) : (st.zikir || 0);
    const nextTotal = n >= 1000 ? Math.max(base, n) : (base + n);
    const bothDone = n >= 1000 || nextTotal >= 1000;
    const nextIst = bothDone ? Math.max(st.wiridIstighfar || 0, snap.wiridIstighfar || 0, 1000) : Math.max(st.wiridIstighfar || 0, nextTotal);
    const nextSho = bothDone ? Math.max(st.wiridSholawat || 0, snap.wiridSholawat || 0, 1000) : (st.wiridSholawat || 0);
    st.zikir = nextTotal;
    st.wiridIstighfar = nextIst;
    st.wiridSholawat = nextSho;
    if (bothDone) st.done.wirid = true;
    await saveDailyState(st);
    if (isSheetBridgeConfigured()) {
      await postSheetAction('sync_wiridan', {
        istighfar: nextIst,
        sholawat: nextSho,
        total: nextTotal,
        bothComplete: bothDone,
        label: 'Telegram',
      });
    }
    await sendMsg(
      token,
      `📿 *Wiridan Tercatat!*\n• Istighfar: *${nextIst.toLocaleString('id-ID')}/1.000*\n• Sholawat: *${nextSho.toLocaleString('id-ID')}/1.000*${bothDone ? '\n✅ *ZIKIR HARIAN ➔ HADIR* & otomatis sinkron ke menu Wiridan web!' : ''}`,
      { replyMarkup: mainReplyKeyboard() }
    );
    return;
  }

  await sendMenuUtama(token, 'Menu cepat permanen ada di bawah (1 baris). Ketuk `/` untuk perintah lengkap: `/menu`, `/agenda`, `/rekap`, `/nasehat`, `/hp`, `/wirid`, `/tambah_tugas`, `/tambah_kampus`, `/tambah_ceramah`, `/besok`, `/ramadan`.');
}

async function handleBotMurojaah(update, token) {
  const utamaTok = getBotToken('utama');

  if (update.callback_query) {
    const cb = update.callback_query;
    const data = String(cb.data || '');
    const chatId = cb.message?.chat?.id;
    const msgId = cb.message?.message_id;
    await answerCallback(token, cb.id, '📖 Tercatat!');

    if (data.startsWith('MUR_ROW_') || data === 'MUR_DONE') {
      const rowIndex = data.startsWith('MUR_ROW_') ? parseInt(data.replace('MUR_ROW_', ''), 10) : 0;
      if (chatId && msgId) {
        await removeButtonFromMessage(token, chatId, msgId, cb.message?.reply_markup, data);
      }
      const res = isSheetBridgeConfigured()
        ? await postSheetAction('sync_murojaah', {
            rowIndex: rowIndex >= 2 ? rowIndex : undefined,
            summary: 'Selesai dari Bot Murojaah',
          })
        : null;
      const names = Array.isArray(res?.updated) && res.updated.length
        ? res.updated.map((u) => `${u.jam ? u.jam + ' ' : ''}${u.nama}`).join(', ')
        : '1 slot MUROJAAH';
      const remTxt = typeof res?.remaining === 'number'
        ? `\nSisa slot MUROJAAH hari ini: *${res.remaining}*`
        : '';
      const ai = await askGeminiCoach('Murojaah Al-Qur\'an', 'HADIR', typeof res?.remaining === 'number' ? `Sisa ${res.remaining} slot menuju target 7 juz.` : '');
      await sendMsg(token, `📖 *1 Slot Murojaah ➔ HADIR*\nBaris: *${escapeMd(names)}*${remTxt}\n\n${ai}`);
      if (utamaTok && utamaTok !== token) {
        await sendMsg(utamaTok, `📖 *Sinkron Murojaah (${timeWib()} WIB)*\nHADIR: *${escapeMd(names)}*${remTxt}`);
      }
    }
    return;
  }

  const text = String(update.message?.text || '').trim();
  if (!text) return;
  const low = text.toLowerCase();
  if (low === '/start' || low === '/menu') {
    const snap = await getLiveSnapshot();
    const pending = getPendingMurojaahRows(snap);
    const kb = buildMurojaahKeyboard(snap);
    if (kb.length === 0) {
      await sendMsg(token, `🎉 *Semua slot MUROJAAH hari ini sudah HADIR!* (${snap.tanggal})\nMasyaAllah, target 7 juz tuntas terjaga.`);
    } else {
      await sendMsg(
        token,
        `📖 *Slot MUROJAAH Belum Selesai (${pending.length} slot)*\nTarget minimal *7 juz/hari* dicicil per sesi. Tekan *1 tombol* sesuai sesi yang sudah selesai (tidak mencentang semua sekaligus):`,
        { replyMarkup: { inline_keyboard: kb } }
      );
    }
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
  const names = Array.isArray(res?.updated) && res.updated.length
    ? res.updated.map((u) => `${u.jam ? u.jam + ' ' : ''}${u.nama}`).join(', ')
    : '1 slot MUROJAAH berikutnya';
  const remTxt = typeof res?.remaining === 'number'
    ? `\nSisa slot MUROJAAH hari ini: *${res.remaining}*`
    : '';
  const ai = await askGeminiCoach('Murojaah Al-Qur\'an', 'HADIR', `Catatan: ${text.slice(0, 120)}`);
  await sendMsg(token, `📖 *Tercatat:* ${escapeMd(text.slice(0, 120))}\n✅ *1 Slot HADIR:* *${escapeMd(names)}*${remTxt}\n\n${ai}`);
  if (utamaTok && utamaTok !== token) {
    await sendMsg(utamaTok, `📖 *Sinkron Murojaah:* ${escapeMd(text.slice(0, 120))} ➔ *${escapeMd(names)}*${remTxt}`);
  }
}

function fmtWibFromMs(ms) {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return timeWib();
  }
}

async function getActiveTelegramPlan(dayIdxOverride) {
  const rawCfg = await getFitnessConfig();
  return resolveEffectiveFitnessPlan({
    dayIdx: dayIdxOverride,
    config: sanitizeFitnessConfig(rawCfg || {}),
  });
}

async function sendFitnessGuideToBot(token, plan) {
  const baseUrl = getAppBaseUrl();
  const guide = formatFitnessGuideTelegram(plan, baseUrl);
  const daySwitchRow = FITNESS_PLANS.slice(1, 5).map((p) => ({
    text: p.dayIdx === plan.dayIdx ? `• ${p.dayName.slice(0, 3)}` : p.dayName.slice(0, 3),
    callback_data: `GYM_DAY_${p.dayIdx}`,
  }));
  const daySwitchRow2 = [FITNESS_PLANS[5], FITNESS_PLANS[6], FITNESS_PLANS[0]].map((p) => ({
    text: p.dayIdx === plan.dayIdx ? `• ${p.dayName.slice(0, 3)}` : p.dayName.slice(0, 3),
    callback_data: `GYM_DAY_${p.dayIdx}`,
  }));
  const kb = [];
  if (baseUrl) {
    kb.push([{ text: '▶️ Buka Timer Headset & Atur Latihan', url: `${baseUrl}/fitness.html?day=${plan.dayIdx}` }]);
    kb.push([{ text: '🖼 Kirim Gambar Gerakan ke Chat', callback_data: `GYM_PHOTOS_${plan.dayIdx}` }]);
  }
  kb.push([{ text: `⏱️ Mulai Countdown ${plan.totalMinutes} Mnt`, callback_data: `GYM_START_${plan.dayIdx}` }]);
  kb.push([{ text: '✅ Selesai & Catat + Kalori Out', callback_data: 'GYM_FINISH_60' }]);
  kb.push(daySwitchRow, daySwitchRow2);
  await sendMsg(token, guide, { replyMarkup: { inline_keyboard: kb } });
}

async function handleBotOlahraga(update, token) {
  const utamaTok = getBotToken('utama');

  async function recordExercise(kind, label) {
    const st = await getDailyState();
    st.done.olahraga = true;
    let finalLabel = label;
    let caloriesOut = 0;
    let durationMin = 0;
    let sessionId = '';
    if (kind === 'fitness') {
      st.done.fitness = true;
      const sess = await getFitnessSession();
      if (sess && (sess.status === 'running' || sess.status === 'paused')) {
        const elapsedMin = Math.max(1, Math.round((Date.now() - Number(sess.startedAt || Date.now())) / 60000));
        const ratio = Math.min(1.5, Math.max(0.2, elapsedMin / Math.max(1, Number(sess.durationMin || 60))));
        caloriesOut = Math.round((Number(sess.estCalories || 400)) * ratio);
        durationMin = elapsedMin;
        sessionId = sess.sessionId || `fit_${todayWib()}_${sess.dayIdx ?? 0}`;
        sess.status = 'completed';
        sess.completedAt = Date.now();
        sess.actualMinutes = elapsedMin;
        sess.estCalories = caloriesOut;
        await saveFitnessSession(sess);
        if (label === 'Fitness / Gym' && sess.planTitle) {
          finalLabel = `Fitness ${sess.cycleShort ? `[${sess.cycleShort}] ` : ''}${sess.planTitle} (${elapsedMin} mnt, ${caloriesOut} kkal out)`;
        }
      } else {
        const todayPlan = await getActiveTelegramPlan();
        caloriesOut = Number(todayPlan.estCalories || 400);
        durationMin = Number(todayPlan.totalMinutes || 60);
        sessionId = `fit_${todayWib()}_${todayPlan.dayIdx}`;
        if (label === 'Fitness / Gym') {
          finalLabel = `Fitness [${todayPlan.cycleShort}] ${todayPlan.title} (~${durationMin} mnt, ${caloriesOut} kkal out)`;
        }
      }
      if (caloriesOut > 0) {
        const kalLog = st.kaloriOutSessions && typeof st.kaloriOutSessions === 'object' ? st.kaloriOutSessions : {};
        kalLog[sessionId] = caloriesOut;
        st.kaloriOutSessions = kalLog;
        st.kaloriOut = Object.values(kalLog).reduce((a, b) => a + (Number(b) || 0), 0);
      }
    }
    st.olahragaDetail = finalLabel;
    await saveDailyState(st);
    const res = isSheetBridgeConfigured()
      ? await postSheetAction('sync_olahraga', { kind, detail: finalLabel, caloriesOut, durationMin, sessionId })
      : null;
    const names = Array.isArray(res?.updated) && res.updated.length
      ? res.updated.map((u) => u.nama).join(', ')
      : '';
    const alreadyNames = Array.isArray(res?.alreadyDone) && res.alreadyDone.length
      ? res.alreadyDone.map((u) => u.nama).join(', ')
      : '';
    let sheetNote = '';
    if (names) {
      sheetNote = `✅ Baris RUTINITAS: *${escapeMd(names)}* ➔ *HADIR*`;
    } else if (res?.alreadyHadir && alreadyNames) {
      sheetNote = `✅ Baris RUTINITAS: *${escapeMd(alreadyNames)}* sudah *HADIR* hari ini`;
    } else if (kind === 'jalan') {
      sheetNote = res
        ? `📝 Tercatat di *OLAHRAGA_LOG* _(baris JALAN KAKI 5000 LANGKAH belum tertandai — pastikan Code.gs terbaru sudah di-deploy ulang)_`
        : `📝 Tercatat di Telegram _(jembatan Google Sheet belum merespons)_`;
    } else {
      sheetNote = `📝 Tercatat di *OLAHRAGA_LOG* _(baris FITNES sengaja TIDAK ikut ditandai HADIR)_`;
    }
    if (caloriesOut > 0) {
      const kalTotal = Number(res?.kaloriOutToday || st.kaloriOut || caloriesOut);
      sheetNote += `\n🔥 *KALORI KELUAR*: *${kalTotal} kkal* (+${caloriesOut} kkal sesi ini)`;
    }
    const ai = await askGeminiCoach(finalLabel, 'HADIR', 'Jenis olahraga dicatat terpisah agar data jujur.');
    await sendMsg(token, `🏅 *${escapeMd(finalLabel)} Tercatat!*\n${sheetNote}\n\n${ai}`);
    if (utamaTok && utamaTok !== token) {
      await sendMsg(utamaTok, `🏅 *Sinkron Olahraga:* ${escapeMd(finalLabel)}\n${sheetNote}`);
    }
  }

  async function startBackgroundFitnessSession(dayIdxOverride) {
    const plan = await getActiveTelegramPlan(dayIdxOverride);
    const durationMin = Math.max(15, Number(plan.totalMinutes || 60));
    const now = Date.now();
    const totalMs = durationMin * 60 * 1000;
    const session = {
      sessionId: `fit_${todayWib()}_${now}`,
      status: 'running',
      tanggal: todayWib(),
      dayIdx: plan.dayIdx,
      cycleIdx: plan.cycleIdx,
      cycleShort: plan.cycleShort,
      planCode: plan.code,
      planTitle: plan.title,
      primaryMuscles: plan.primaryMuscles,
      durationMin,
      estCalories: Number(plan.estCalories || 400),
      startedAt: now,
      endsAt: now + totalMs,
      halfwayAt: now + Math.round(totalMs / 2),
      remainingMs: totalMs,
      stepIndex: 0,
      completedIds: [],
      halfwaySent: false,
      finishSent: false,
      updatedAt: now,
    };
    await saveFitnessSession(session);
    const baseUrl = getAppBaseUrl();
    const kb = [];
    if (baseUrl) {
      kb.push([{ text: '▶️ Buka Timer Suara Headset', url: `${baseUrl}/fitness.html?day=${plan.dayIdx}` }]);
    }
    kb.push([{ text: '📋 Lihat Panduan Lengkap', callback_data: `GYM_DAY_${plan.dayIdx}` }]);
    kb.push([{ text: '✅ Selesai & Catat + Kalori Out', callback_data: 'GYM_FINISH_60' }]);
    kb.push([{ text: '❌ Batalkan Sesi', callback_data: 'GYM_CANCEL' }]);

    await sendMsg(
      token,
      [
        `⏱️ *COUNTDOWN FITNESS DIMULAI (${timeWib()} WIB)*`,
        `🔥 Program: *${escapeMd(plan.title)}* _(${escapeMd(plan.cycleShort)})_`,
        `💪 Otot Fokus: *${escapeMd((plan.primaryMuscles || []).join(', '))}*`,
        `🎯 Durasi: *${durationMin} menit* (~${plan.estCalories} kkal out) → selesai pukul *${fmtWibFromMs(session.endsAt)} WIB*`,
        `✨ _"${escapeMd(plan.motivation)}"_`,
        ``,
        `Awali dengan *${escapeMd(plan.exercises[0]?.name || 'Mini Stepper')}* (${plan.exercises[0]?.durationMin || 10} mnt). 💧`,
      ].join('\n'),
      { replyMarkup: { inline_keyboard: kb } }
    );
  }

  if (update.callback_query) {
    const cb = update.callback_query;
    const data = String(cb.data || '');
    if (data === 'GYM_GUIDE') {
      await answerCallback(token, cb.id, '📋 Mengirim panduan fokus otot...');
      await sendFitnessGuideToBot(token, await getActiveTelegramPlan());
    } else if (data.startsWith('GYM_DAY_')) {
      const idx = parseInt(data.replace('GYM_DAY_', ''), 10);
      await answerCallback(token, cb.id, '📋 Panduan hari dipilih');
      await sendFitnessGuideToBot(token, await getActiveTelegramPlan(idx));
    } else if (data.startsWith('GYM_PHOTOS_')) {
      const idx = parseInt(data.replace('GYM_PHOTOS_', ''), 10);
      const plan = await getActiveTelegramPlan(idx);
      const baseUrl = getAppBaseUrl();
      await answerCallback(token, cb.id, '🖼 Mengirim gambar gerakan...');
      if (!baseUrl) {
        await sendMsg(token, '⚠️ URL aplikasi (`APP_URL`) belum diatur, jadi gambar belum bisa dikirim langsung. Lihat instruksi teks di panduan ya.');
      } else {
        const chatId = getEnv('TELEGRAM_CHAT_ID') || String(cb.message?.chat?.id || '');
        const seen = new Set();
        const uniqueEx = plan.exercises.filter((ex) => {
          if (seen.has(ex.image)) return false;
          seen.add(ex.image);
          return true;
        });
        for (const ex of uniqueEx.slice(0, 6)) {
          await tgCall(token, 'sendPhoto', {
            chat_id: chatId,
            photo: `${baseUrl}${ex.image}`,
            caption: `🏋️ ${ex.name} (${ex.durationMin} mnt)\n• ${ex.sets} set × ${ex.reps}${ex.restSec ? ` • Istirahat ${ex.restSec} dtk` : ''}\n• Alat: ${ex.station}\n• Langkah: ${ex.steps[0]}\n• Aman: ${ex.safetyTip}`,
          });
        }
      }
    } else if (data === 'GYM_START' || data.startsWith('GYM_START_')) {
      const idxRaw = data === 'GYM_START' ? undefined : parseInt(data.replace('GYM_START_', ''), 10);
      await answerCallback(token, cb.id, '⏱️ Countdown dimulai!');
      await startBackgroundFitnessSession(idxRaw);
    } else if (data === 'GYM_CANCEL') {
      const cur = await getFitnessSession();
      if (cur) {
        cur.status = 'cancelled';
        cur.updatedAt = Date.now();
        await saveFitnessSession(cur);
      }
      await answerCallback(token, cb.id, 'Sesi dibatalkan');
      await sendMsg(token, 'ℹ️ Sesi countdown fitness dibatalkan. Kapan pun siap, tekan *Mulai Countdown* lagi ya!', {
        replyMarkup: { inline_keyboard: buildOlahragaKeyboard() },
      });
    } else if (data === 'GYM_FITNESS' || data === 'GYM_DONE' || data === 'GYM_FINISH_60') {
      await answerCallback(token, cb.id, '🏋️ Fitness tercatat!');
      await recordExercise('fitness', 'Fitness / Gym');
    } else if (data === 'GYM_SEPEDA') {
      await answerCallback(token, cb.id, '🚴 Tercatat!');
      await recordExercise('sepeda', 'Sepedaan');
    } else if (data === 'GYM_JALAN' || data === 'GYM_LIGHT') {
      await answerCallback(token, cb.id, '🚶 Tercatat!');
      await recordExercise('jalan', 'Jalan Kaki');
    } else if (data === 'GYM_SKIP') {
      await answerCallback(token, cb.id, '⏭️ Nanti');
      const ai = await askGeminiCoach('Olahraga / Fitness', 'GHOIB', 'Pengguna menunda latihan hari ini.');
      await sendMsg(token, `⏳ *Belum Olahraga*\n${ai}`, {
        replyMarkup: { inline_keyboard: buildOlahragaKeyboard() },
      });
    }
    return;
  }

  const text = String(update.message?.text || '').trim();
  const low = text.toLowerCase();
  if (!text) return;
  if (low === '/start' || low === '/menu') {
    await sendMsg(
      token,
      '🏋️ *Bot Olahraga & Fitness Home Gym Aktif!*\nSiap mengawal latihan *60–65 menit* sesuai alat ONETWOFIT Anda — lengkap dengan panduan bergambar & countdown latar belakang!\n\nPerintah cepat: `/fitness` (panduan), `/mulai` (countdown 60+ mnt), atau pilih tombol:',
      { replyMarkup: { inline_keyboard: buildOlahragaKeyboard() } }
    );
    return;
  }
  if (/^\/?(fitness|jadwal|panduan|program)\b/.test(low)) {
    await sendFitnessGuideToBot(token, getFitnessPlanByDay());
    return;
  }
  if (/^\/?(mulai|timer|countdown)\b/.test(low)) {
    await startBackgroundFitnessSession();
    return;
  }
  if (/(sepeda|gowes|cycling|bike)/.test(low)) {
    await recordExercise('sepeda', text.slice(0, 80));
  } else if (/(jalan|lari|jogging|walk|run|senam|ringan)/.test(low)) {
    await recordExercise('jalan', text.slice(0, 80));
  } else if (/^(1|sudah|done|selesai)$/.test(low) || /(gym|fitnes|fitness|workout|beban)/.test(low)) {
    await recordExercise('fitness', text.slice(0, 80));
  } else {
    const ai = await askGeminiCoach('Olahraga / Gym', 'GHOIB');
    await sendMsg(token, `⚠️ *Belum Olahraga*\n${ai}`, { replyMarkup: { inline_keyboard: buildOlahragaKeyboard() } });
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
