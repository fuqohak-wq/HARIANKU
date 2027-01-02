import {
  formatFitnessGuideTelegram,
  resolveEffectiveFitnessPlan,
  sanitizeFitnessConfig,
} from './_lib/fitness-plan.js';
import { fetchSheetStatus, isSheetBridgeConfigured, postSheetAction } from './_lib/sheets.js';
import {
  askGeminiStrictChase,
  buildAgendaFromSnapshot,
  buildExecutiveRadarCard,
  buildHydrationAndTaskCard,
  buildMenuKeyboardFromSnapshot,
  buildMurojaahKeyboard,
  buildOlahragaKeyboard,
  buildRekapFromSnapshot,
  claimDailySlot,
  currentWibMinutes,
  escapeMd,
  generateFullNasehatAI,
  getAppBaseUrl,
  getBotToken,
  getDailyState,
  getFitnessConfig,
  getFitnessSession,
  getLiveSnapshot,
  getPendingMurojaahRows,
  getWaterScheduleSlots,
  isRamadanNow,
  mainReplyKeyboard,
  makeProgressBar,
  parseStartMinutes,
  saveFitnessSession,
  sendMsg,
  tgCall,
  timeWib,
  verifyBearerCron,
} from './_lib/telegram.js';

export const config = {
  maxDuration: 25,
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
    const ram = await isRamadanNow();
    return res.status(200).json({
      ok: true,
      job: 'diagnosa',
      wib: timeWib(),
      ramadan: ram,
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
    const div = '━━━━━━━━━━━━━━━━━━';
    const headerMsg = [
      `🌅 *BRIEFING PAGI*  •  ${snap.tanggal}`,
      div,
      `\`Rutinitas  ${makeProgressBar(snap.hadir, snap.total, 8)} ${snap.hadir}/${snap.total}\``,
      `\`Tugas      ${snap.tugasCount} pending  •  Ceramah ${snap.ceramahCount}  •  Kampus ${snap.kampusCount}\``,
      `\`Layar HP   ${snap.hpMinutes || 0} / 120 mnt\``,
      div,
      `🧠 _“${escapeMd(advice)}”_`,
    ].join('\n');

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
      const murKb = buildMurojaahKeyboard(snap);
      await sendMsg(rawMurojaah, `${headerMsg}\n\n${agText}`, {
        replyMarkup: murKb.length ? { inline_keyboard: murKb.slice(0, 8) } : undefined,
      });
    }
    const rawOlahraga = getBotToken('olahraga');
    if (rawOlahraga && rawOlahraga !== tokUtama) {
      await sendMsg(rawOlahraga, `${headerMsg}\n\n${agText}`, {
        replyMarkup: { inline_keyboard: buildOlahragaKeyboard() },
      });
    }
  } else if (job === 'nasehat' || job === 'siang') {
    const dayStateN = await getDailyState();
    const fitDoneN = Boolean(dayStateN.done?.fitness) || (snap.rows || []).some(
      (r) => /(fitnes|fitness|gym)/i.test(String(r.kegiatan || '')) && r.status === 'HADIR'
    );
    const card = await buildExecutiveRadarCard(snap, fitDoneN);
    result = await sendMsg(tokUtama, card.text, { replyMarkup: card.replyMarkup });
  } else if (job === 'jadwal') {
    const nowMin = currentWibMinutes();
    const sentParts = [];

    // 1. Cek slot RUTINITAS (jendela catch-up 95 menit agar keterlambatan cron GitHub tidak menghilangkan notif)
    const candidate = (snap.belum || []).filter((item) => {
      const startMin = parseStartMinutes(item.jam);
      if (startMin === null) return false;
      const diff = nowMin - startMin;
      return diff >= -10 && diff <= 95;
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
      sentParts.push(`rutinitas:${due.length}`);

      // Kirim pengingat khusus Olahraga / Fitness (jenis terpisah!)
      const dueGym = due.filter((d) => /olahraga|fitness|fitnes|gym|sepeda|jalan/i.test(d.kegiatan));
      if (dueGym.length > 0 && tokOlahraga && tokOlahraga !== tokUtama) {
        const gymLines = dueGym.map((d) => `• *${escapeMd(d.jam || '')}* ${escapeMd(d.kegiatan)}`).join('\n');
        await sendMsg(
          tokOlahraga,
          `🏋️ *Waktunya Olahraga (${timeWib()} WIB)*\n${gymLines}\n\nPilih jenis olahraga yang dilakukan (sepedaan/jalan tidak ikut menandai FITNES):`,
          { replyMarkup: { inline_keyboard: buildOlahragaKeyboard() } }
        );
        sentParts.push(`olahraga:${dueGym.length}`);
      }

      // Kirim pengingat khusus per SLOT MUROJAAH (satu tombol per baris, tidak mencentang semua!)
      const dueMur = due.filter((d) => /murojaah|murajaah/i.test(d.kegiatan));
      if (dueMur.length > 0 && tokMurojaah && tokMurojaah !== tokUtama) {
        const murButtons = dueMur.map((d) => [{
          text: `✅ ${d.jam ? d.jam.split('-')[0].trim() + ' ' : ''}${String(d.kegiatan || 'Murojaah').slice(0, 30)}`.trim(),
          callback_data: `MUR_ROW_${d.row}`,
        }]);
        const murLines = dueMur.map((d) => `• *${escapeMd(d.jam || '')}* ${escapeMd(d.kegiatan)}`).join('\n');
        await sendMsg(
          tokMurojaah,
          `📖 *Waktunya Slot Murojaah (${timeWib()} WIB)*\n${murLines}\n\nTarget 7 juz/hari dicicil — tekan slot yang sudah selesai:`,
          { replyMarkup: { inline_keyboard: murButtons } }
        );
        sentParts.push(`murojaah:${dueMur.length}`);
      }
    }

    // 2. KARTU GABUNGAN: AIR MINUM 10 GELAS + TUGAS HARI INI (selalu diingatkan berulang!)
    //    - Jika air < 10 & tertinggal: tiap ~30 menit (06:00–21:00 WIB; Ramadan 18:10–04:20 WIB)
    //    - Jika air sudah 10/10 tapi masih ada tugas/ceramah/kampus: tetap ingatkan tiap ~60 menit (07:00–21:00 WIB)
    const ram = await isRamadanNow();
    const curMinum = snap.minum || 0;
    const openTaskCount = (snap.tugasCount || 0) + (snap.ceramahCount || 0) + (snap.kampusCount || 0);
    const inHydrationWindow = ram.active
      ? (nowMin >= 18 * 60 + 5 || nowMin <= 4 * 60 + 20)
      : (nowMin >= 6 * 60 && nowMin <= 21 * 60);

    let waterDue = false;
    let expectedCount = 10;
    if (curMinum < 10 && inHydrationWindow) {
      const slots = getWaterScheduleSlots(ram.active);
      expectedCount = ram.active
        ? slots.filter((s) => {
            const evening = nowMin >= 18 * 60;
            const slotEvening = s.min >= 18 * 60;
            if (evening) return slotEvening && nowMin >= s.min;
            return slotEvening || nowMin >= s.min;
          }).length
        : (nowMin >= 17 * 60 + 15 ? 10 : slots.filter((s) => nowMin >= s.min).length);
      waterDue = Math.max(0, expectedCount - curMinum) > 0;
    }

    const taskOnlyDue = !waterDue && openTaskCount > 0 && nowMin >= 7 * 60 && nowMin <= 21 * 60;
    if (waterDue || taskOnlyDue) {
      const bucket = waterDue ? Math.floor(nowMin / 30) : Math.floor(nowMin / 60);
      const claimKey = waterDue
        ? `water_task_${ram.active ? 'ram' : 'std'}_${bucket}`
        : `task_only_${bucket}`;
      if (await claimDailySlot(claimKey)) {
        const card = await buildHydrationAndTaskCard(snap, {
          ramActive: ram.active,
          expectedCount,
          eveningCatchup: !ram.active && nowMin >= 18 * 60,
        });
        const wRes = await sendMsg(tokUtama, card.text, { replyMarkup: card.replyMarkup });
        if (!result?.ok) result = wRes;
        sentParts.push(waterDue ? `water_task:${curMinum}/${expectedCount}` : `task_nudge:${openTaskCount}`);
      }
    }

    // 3. Kawal Countdown Fitness Latar Belakang (berjalan meski layar HP dikunci!)
    const activeFit = await getFitnessSession();
    if (activeFit && activeFit.status === 'running') {
      const nowMs = Date.now();
      const baseUrl = getAppBaseUrl();
      if (!activeFit.halfwaySent && activeFit.halfwayAt && nowMs >= Number(activeFit.halfwayAt)) {
        activeFit.halfwaySent = true;
        await saveFitnessSession(activeFit);
        const halfMin = Math.round(Number(activeFit.durationMin || 60) / 2);
        const halfRes = await sendMsg(
          tokOlahraga,
          [
            `🔥 *SETENGAH JALAN! (${halfMin} MENIT TERCAPAI)*`,
            `Program: *${escapeMd(activeFit.planTitle || 'Fitness Home Gym')}*`,
            `Tetap jaga napas, minum 3-4 teguk air putih 💧, dan lanjutkan setengah sesi terakhir dengan teknik rapi!`,
          ].join('\n'),
          {
            replyMarkup: {
              inline_keyboard: [
                ...(baseUrl ? [[{ text: '▶️ Buka Timer & Panduan', url: `${baseUrl}/fitness.html?day=${activeFit.dayIdx ?? ''}` }]] : []),
                [{ text: '✅ Selesai & Catat Fitness', callback_data: 'GYM_FINISH_60' }],
              ],
            },
          }
        );
        if (!result?.ok) result = halfRes;
        sentParts.push('fit_halfway');
      }
      if (!activeFit.finishSent && activeFit.endsAt && nowMs >= Number(activeFit.endsAt)) {
        activeFit.finishSent = true;
        await saveFitnessSession(activeFit);
        const doneRes = await sendMsg(
          tokOlahraga,
          [
            `🏆 *WAKTUNYA TUNTAS! COUNTDOWN ${activeFit.durationMin || 60} MENIT SELESAI!*`,
            `Program: *${escapeMd(activeFit.planTitle || 'Fitness Home Gym')}* (~${activeFit.estCalories || 400} kkal)`,
            `Luar biasa Mas! Lakukan pendinginan singkat lalu ketuk tombol di bawah agar *FITNESS otomatis tercatat HADIR* di Telegram & Google Sheet:`,
          ].join('\n'),
          {
            replyMarkup: {
              inline_keyboard: [
                [{ text: '✅ SELESAI & CATAT FITNESS', callback_data: 'GYM_FINISH_60' }],
                ...(baseUrl ? [[{ text: '▶️ Buka Ringkasan Sesi', url: `${baseUrl}/fitness.html?day=${activeFit.dayIdx ?? ''}` }]] : []),
              ],
            },
          }
        );
        if (!result?.ok) result = doneRes;
        sentParts.push('fit_finish_alert');
      }
    }

    // 3b. Kirim jadwal & panduan fitness otomatis 60-65 mnt sekali setiap pagi (05:00-06:30 WIB)
    const dayState = await getDailyState();
    const fitnessDoneToday = Boolean(dayState.done?.fitness) || (snap.rows || []).some(
      (r) => /(fitnes|fitness|gym)/i.test(String(r.kegiatan || '')) && r.status === 'HADIR'
    );
    if (!fitnessDoneToday && nowMin >= 5 * 60 && nowMin <= 6 * 60 + 30) {
      if (await claimDailySlot('fit_guide_daily')) {
        const fitCfg = sanitizeFitnessConfig((await getFitnessConfig()) || {});
        const plan = resolveEffectiveFitnessPlan({ config: fitCfg });
        const guideRes = await sendMsg(tokOlahraga, formatFitnessGuideTelegram(plan, getAppBaseUrl()), {
          replyMarkup: { inline_keyboard: buildOlahragaKeyboard({ dayIdx: plan.dayIdx }) },
        });
        if (!result?.ok) result = guideRes;
        sentParts.push('fit_guide_daily');
      }
    }

    // 3c. Kejar FITNESS terus-menerus (06:00–18:00 WIB, tiap ~50 menit) jika belum selesai & tidak sedang sesi aktif!
    const isActivelyTraining = activeFit && activeFit.status === 'running' && Date.now() < Number(activeFit.endsAt || 0);
    if (!fitnessDoneToday && !isActivelyTraining && nowMin >= 6 * 60 && nowMin <= 18 * 60) {
      const fitBucket = Math.floor(nowMin / 50);
      if (await claimDailySlot(`fit_chase_${fitBucket}`)) {
        const fitCfg = sanitizeFitnessConfig((await getFitnessConfig()) || {});
        const plan = resolveEffectiveFitnessPlan({ config: fitCfg });
        const strictFit = await askGeminiStrictChase('fitness', snap);
        const fitRes = await sendMsg(
          tokOlahraga,
          `🚨 *BELUM FITNESS! (${timeWib()} WIB)*\nJadwal hari ini: *${escapeMd(plan.title)}* _(${escapeMd(plan.cycleShort)} • ${plan.totalMinutes} mnt • ~${plan.estCalories} kkal out)_\n✨ _${escapeMd(plan.motivation)}_\n\n${strictFit}\n\nKlik *Panduan / Mulai Countdown* atau *Selesai* agar tidak dikejar lagi:`,
          { replyMarkup: { inline_keyboard: buildOlahragaKeyboard({ dayIdx: plan.dayIdx }) } }
        );
        if (!result?.ok) result = fitRes;
        sentParts.push(`fit_chase:${fitBucket}`);
      }
    }

    // 4. Kejar MUROJAAH terus-menerus (03:00–20:00 WIB, tiap ~55 menit) bahasa KERAS jika belum tuntas 7 juz!
    const pendingMurChase = getPendingMurojaahRows(snap);
    if ((!snap.fromSheet || pendingMurChase.length > 0) && nowMin >= 3 * 60 && nowMin <= 20 * 60) {
      const murBucket = Math.floor(nowMin / 55);
      if (await claimDailySlot(`mur_chase_${murBucket}`)) {
        const strictMur = await askGeminiStrictChase(
          'murojaah',
          snap,
          pendingMurChase.length ? `Slot tersisa: ${pendingMurChase.map((m) => m.kegiatan).slice(0, 4).join(', ')}` : ''
        );
        const murKb = buildMurojaahKeyboard(snap);
        const murRes = await sendMsg(
          tokMurojaah,
          `🔥 *PERINGATAN KERAS MUROJAAH (${timeWib()} WIB)*\nSisa slot: *${pendingMurChase.length || 'beberapa'}* _(target 7 juz belum tuntas!)_\n\n${strictMur}`,
          {
            replyMarkup: {
              inline_keyboard: murKb.length
                ? murKb.slice(0, 6)
                : [[{ text: '✅ 1 Slot Murojaah Selesai', callback_data: 'MUR_DONE' }]],
            },
          }
        );
        if (!result?.ok) result = murRes;
        sentParts.push(`mur_chase:${murBucket}`);
      }
    }

    // 5. RADAR EKSEKUTIF AI PER JAM (07:00–21:00 WIB) — visual, berprogress bar, tajam!
    if (nowMin >= 7 * 60 && nowMin <= 21 * 60 + 5) {
      const hourBucket = Math.floor(nowMin / 60);
      if (await claimDailySlot(`hourly_shortage_${hourBucket}`)) {
        const radarCard = await buildExecutiveRadarCard(snap, fitnessDoneToday);
        const hrRes = await sendMsg(tokUtama, radarCard.text, { replyMarkup: radarCard.replyMarkup });
        if (!result?.ok) result = hrRes;
        sentParts.push(`hourly_ai:${hourBucket}`);
      }
    }

    // 6. Pertanyaan Malam Jam 20:00 WIB: "Apa agenda yang ingin kamu lakukan besok?"
    if (nowMin >= 20 * 60 && nowMin <= 20 * 60 + 55) {
      if (await claimDailySlot('agenda_besok_2000')) {
        const div = '━━━━━━━━━━━━━━━━━━';
        const agRes = await sendMsg(
          tokUtama,
          [
            `🌙 *AGENDA BESOK*  •  ${timeWib()} WIB`,
            div,
            `Apa agenda yang ingin kamu lakukan besok?`,
            '',
            `Balas pesan ini _(boleh banyak baris sekaligus)_:`,
            `📝 *TUGAS*  ▸  \`Beli obat asam urat\``,
            `🎤 *CERAMAH*  ▸  \`Ceramah ba'da isya | Masjid Al-Ikhlas\``,
            `🎓 *KAMPUS*  ▸  \`Rapat prodi 09:00 | Ruang Dekan\``,
            div,
            `_Tambahkan tanggal bila perlu: \`besok\`, \`lusa\`, \`jumat\`, atau \`02/01\`._`,
          ].join('\n'),
          { replyMarkup: { force_reply: true, input_field_placeholder: 'Tulis agenda besok di sini...' } }
        );
        if (!result?.ok) result = agRes;
        sentParts.push('agenda_besok_2000');
      }
    }

    if (sentParts.length === 0) {
      result = { ok: true, skipped: `Tidak ada jadwal/minum/kejaran baru jatuh tempo di ${timeWib()} WIB` };
    } else if (!result?.ok) {
      result = { ok: true, sentParts };
    }
  } else if (job === 'minum') {
    const ram = await isRamadanNow();
    const nowMin = currentWibMinutes();
    if (ram.active && nowMin >= 4 * 60 + 25 && nowMin < 18 * 60) {
      result = { ok: true, skipped: 'Mode Ramadan: pengingat minum siang hari dijeda sampai waktu berbuka.' };
    } else if ((snap.minum || 0) < 10 || (snap.tugasCount || 0) > 0) {
      const slots = getWaterScheduleSlots(ram.active);
      const expectedCount = ram.active
        ? slots.filter((s) => (nowMin >= 18 * 60 ? (s.min >= 18 * 60 && nowMin >= s.min) : (s.min >= 18 * 60 || nowMin >= s.min))).length
        : (nowMin >= 17 * 60 + 15 ? 10 : slots.filter((s) => nowMin >= s.min).length);
      const card = await buildHydrationAndTaskCard(snap, {
        ramActive: ram.active,
        expectedCount,
        eveningCatchup: !ram.active && nowMin >= 18 * 60,
      });
      result = await sendMsg(tokUtama, card.text, { replyMarkup: card.replyMarkup });
    } else {
      result = { ok: true, skipped: 'Target minum & tugas sudah tuntas' };
    }
  } else if (job === 'olahraga') {
    const belumOlahraga = (snap.belum || []).some((r) => /olahraga|fitness|fitnes|gym|sepeda|jalan/i.test(r.kegiatan));
    if (!snap.fromSheet || belumOlahraga) {
      const plan = getFitnessPlanByDay();
      result = await sendMsg(
        tokOlahraga,
        formatFitnessGuideTelegram(plan, getAppBaseUrl()),
        { replyMarkup: { inline_keyboard: buildOlahragaKeyboard({ dayIdx: plan.dayIdx }) } }
      );
    } else {
      result = { ok: true, skipped: 'Olahraga sudah HADIR di RUTINITAS' };
    }
  } else if (job === 'murojaah') {
    const pendingMur = getPendingMurojaahRows(snap);
    if (!snap.fromSheet || pendingMur.length > 0) {
      const murKb = buildMurojaahKeyboard(snap);
      result = await sendMsg(
        tokMurojaah,
        `📖 *Pengingat Murojaah (${timeWib()} WIB)*\nSisa *${pendingMur.length || 'beberapa'}* slot hari ini menuju target 7 juz. Pilih slot yang sudah selesai:`,
        {
          replyMarkup: {
            inline_keyboard: murKb.length ? murKb.slice(0, 8) : [[{ text: '✅ 1 Slot Murojaah Selesai', callback_data: 'MUR_DONE' }]],
          },
        }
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
      const murKb = buildMurojaahKeyboard(snap);
      reports.murojaah = await sendMsg(tokMurojaah, `📖 *Tes Bot Murojaah OK* (${timeWib()} WIB)`, {
        replyMarkup: {
          inline_keyboard: murKb.length ? murKb.slice(0, 5) : [[{ text: '✅ 1 Slot Murojaah Selesai', callback_data: 'MUR_DONE' }]],
        },
      });
    }
    if (getBotToken('olahraga')) {
      reports.olahraga = await sendMsg(tokOlahraga, `🏋️ *Tes Bot Fitness/Olahraga OK* (${timeWib()} WIB)`, {
        replyMarkup: { inline_keyboard: buildOlahragaKeyboard() },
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
