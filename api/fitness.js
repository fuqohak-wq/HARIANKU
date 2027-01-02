import {
  DEFAULT_WEIGHT_KG,
  EXERCISE_CATALOG,
  FITNESS_PLANS,
  MUSCLE_GROUPS,
  WEEK_CYCLES,
  calculatePlanCalories,
  formatFitnessGuideTelegram,
  getCurrentCycleIndex,
  resolveEffectiveFitnessPlan,
  sanitizeFitnessConfig,
} from './_lib/fitness-plan.js';
import { isSheetBridgeConfigured, postSheetAction } from './_lib/sheets.js';
import {
  buildOlahragaKeyboard,
  clearFitnessConfig,
  escapeMd,
  getAppBaseUrl,
  getBotToken,
  getDailyState,
  getFitnessConfig,
  getFitnessSession,
  saveDailyState,
  saveFitnessConfig,
  saveFitnessSession,
  sendMsg,
  timeWib,
  todayWib,
} from './_lib/telegram.js';

export const config = {
  maxDuration: 15,
};

function parseBody(req) {
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body || '{}') || {};
    } catch {
      return {};
    }
  }
  return req.body && typeof req.body === 'object' ? req.body : {};
}

function fmtWibTimeFromMs(ms) {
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

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const dayParam = req.query?.day ?? urlObj.searchParams.get('day');
    const cycleParam = req.query?.cycle ?? urlObj.searchParams.get('cycle');
    const rawConfig = await getFitnessConfig();
    const fitnessConfig = sanitizeFitnessConfig(rawConfig || {});
    const dayIdx = dayParam !== null && dayParam !== undefined && dayParam !== '' ? Number(dayParam) : undefined;
    const cycleIdx = cycleParam !== null && cycleParam !== undefined && cycleParam !== '' ? Number(cycleParam) : undefined;
    const todayPlan = resolveEffectiveFitnessPlan({ dayIdx, cycleIdx, config: fitnessConfig });
    const session = await getFitnessSession();
    const daily = await getDailyState();
    const autoCycleIdx = getCurrentCycleIndex();

    return res.status(200).json({
      ok: true,
      tanggal: todayWib(),
      jam: timeWib(),
      fitnessDoneToday: Boolean(daily?.done?.fitness),
      kaloriOutToday: Number(daily?.kaloriOut || 0),
      todayPlan,
      autoCycleIdx,
      cycles: WEEK_CYCLES,
      muscleGroups: MUSCLE_GROUPS,
      catalog: EXERCISE_CATALOG,
      config: fitnessConfig,
      plans: FITNESS_PLANS.map((p) => {
        const eff = resolveEffectiveFitnessPlan({ dayIdx: p.dayIdx, cycleIdx, config: fitnessConfig });
        return {
          dayIdx: eff.dayIdx,
          dayName: eff.dayName,
          code: eff.code,
          title: eff.title,
          primaryMuscles: eff.primaryMuscles,
          avoidMuscles: eff.avoidMuscles,
          totalMinutes: eff.totalMinutes,
          estCalories: eff.estCalories,
          cycleShort: eff.cycleShort,
        };
      }),
      session,
      appUrl: getAppBaseUrl(),
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const body = parseBody(req);
  const action = String(body.action || '').toLowerCase();
  const tokOlahraga = getBotToken('olahraga') || getBotToken('utama');
  const tokUtama = getBotToken('utama');
  const appUrl = getAppBaseUrl();

  if (action === 'save_config') {
    const clean = sanitizeFitnessConfig(body.config || body);
    await saveFitnessConfig(clean);
    const todayPlan = resolveEffectiveFitnessPlan({
      dayIdx: body.dayIdx !== undefined ? Number(body.dayIdx) : undefined,
      cycleIdx: body.cycleIdx !== undefined ? Number(body.cycleIdx) : undefined,
      config: clean,
    });
    return res.status(200).json({ ok: true, action, config: clean, todayPlan });
  }

  if (action === 'reset_config') {
    await clearFitnessConfig();
    const clean = sanitizeFitnessConfig({ weightKg: DEFAULT_WEIGHT_KG, weekOverride: 'auto' });
    const todayPlan = resolveEffectiveFitnessPlan({
      dayIdx: body.dayIdx !== undefined ? Number(body.dayIdx) : undefined,
      config: clean,
    });
    return res.status(200).json({ ok: true, action, config: clean, todayPlan });
  }

  const rawConfig = await getFitnessConfig();
  const fitnessConfig = sanitizeFitnessConfig(rawConfig || {});
  const plan = resolveEffectiveFitnessPlan({
    dayIdx: body.dayIdx !== undefined ? Number(body.dayIdx) : undefined,
    cycleIdx: body.cycleIdx !== undefined ? Number(body.cycleIdx) : undefined,
    config: fitnessConfig,
  });

  if (action === 'start') {
    const durationMin = Math.max(15, Math.round(Number(body.durationMin || plan.totalMinutes || 60)));
    const now = Date.now();
    const totalMs = durationMin * 60 * 1000;
    const estCalories = Math.max(
      50,
      Math.round(Number(body.estCalories || calculatePlanCalories(plan.exercises, fitnessConfig.weightKg, plan.metFactor)))
    );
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
      estCalories,
      weightKg: fitnessConfig.weightKg,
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

    if (tokOlahraga && body.notify !== false) {
      await sendMsg(
        tokOlahraga,
        [
          `⏱️ *SESI FITNESS DIMULAI (${timeWib()} WIB)*`,
          `🔥 Program: *${escapeMd(plan.title)}* (${escapeMd(plan.cycleShort)})`,
          `💪 Fokus Otot: *${escapeMd((plan.primaryMuscles || []).join(', '))}*`,
          `🎯 Target: *${durationMin} menit* • Estimasi *~${estCalories} kkal keluar* (selesai pukul *${fmtWibTimeFromMs(session.endsAt)} WIB*)`,
          `✨ _"${escapeMd(plan.motivation)}"_`,
        ].join('\n'),
        {
          replyMarkup: {
            inline_keyboard: [
              ...(appUrl ? [[{ text: '▶️ Buka Timer Suara Headset', url: `${appUrl.replace(/\/+$/, '')}/fitness.html?day=${plan.dayIdx}` }]] : []),
              [{ text: '✅ Selesai & Catat + Kalori Out', callback_data: 'GYM_FINISH_60' }],
              [{ text: '❌ Batalkan Sesi', callback_data: 'GYM_CANCEL' }],
            ],
          },
        }
      );
    }

    return res.status(200).json({ ok: true, action, session });
  }

  if (action === 'pause') {
    const cur = await getFitnessSession();
    if (!cur || cur.status === 'completed' || cur.status === 'cancelled') {
      return res.status(200).json({ ok: true, action, session: cur || null });
    }
    const now = Date.now();
    const remainingMs = Math.max(0, Number(cur.endsAt || now) - now);
    cur.status = 'paused';
    cur.remainingMs = remainingMs;
    cur.updatedAt = now;
    await saveFitnessSession(cur);
    return res.status(200).json({ ok: true, action, session: cur });
  }

  if (action === 'resume') {
    const cur = await getFitnessSession();
    if (!cur || cur.status === 'completed' || cur.status === 'cancelled') {
      return res.status(200).json({ ok: true, action, session: cur || null });
    }
    const now = Date.now();
    const rem = Math.max(60000, Number(cur.remainingMs || cur.durationMin * 60000));
    cur.status = 'running';
    cur.endsAt = now + rem;
    if (!cur.halfwaySent) {
      cur.halfwayAt = now + Math.round(rem / 2);
    }
    cur.updatedAt = now;
    await saveFitnessSession(cur);
    return res.status(200).json({ ok: true, action, session: cur });
  }

  if (action === 'progress') {
    const cur = await getFitnessSession();
    if (cur) {
      cur.stepIndex = Math.max(0, parseInt(body.stepIndex || 0, 10) || 0);
      if (Array.isArray(body.completedIds)) {
        cur.completedIds = body.completedIds.slice(0, 30).map((x) => String(x));
      }
      cur.updatedAt = Date.now();
      await saveFitnessSession(cur);
    }
    return res.status(200).json({ ok: true, action, session: cur || null });
  }

  if (action === 'cancel') {
    const cur = await getFitnessSession();
    if (cur) {
      cur.status = 'cancelled';
      cur.updatedAt = Date.now();
      await saveFitnessSession(cur);
    }
    return res.status(200).json({ ok: true, action, session: cur || null });
  }

  if (action === 'send_guide') {
    if (!tokOlahraga) {
      return res.status(503).json({ ok: false, error: 'Token Bot Olahraga/Utama belum diatur.' });
    }
    const guideText = formatFitnessGuideTelegram(plan, appUrl);
    const tgRes = await sendMsg(tokOlahraga, guideText, {
      replyMarkup: { inline_keyboard: buildOlahragaKeyboard({ dayIdx: plan.dayIdx }) },
    });
    return res.status(tgRes?.ok ? 200 : 502).json({ ok: Boolean(tgRes?.ok), action, tgRes });
  }

  if (action === 'finish') {
    const now = Date.now();
    const cur = await getFitnessSession();
    const actualMinutes = Math.max(
      1,
      Math.min(
        240,
        Math.round(
          Number(body.elapsedMinutes) ||
            (cur?.startedAt ? (now - Number(cur.startedAt)) / 60000 : plan.totalMinutes)
        )
      )
    );
    const basePlanCal = calculatePlanCalories(plan.exercises, fitnessConfig.weightKg, plan.metFactor);
    const scaledCal = Math.round(basePlanCal * (actualMinutes / Math.max(1, plan.totalMinutes)));
    const rawRequestedCal = Number(body.estCalories || cur?.estCalories || 0);
    const estCalories = Math.max(
      10,
      Math.min(2000, Math.round(rawRequestedCal > 0 ? rawRequestedCal : scaledCal))
    );
    const title = String(body.planTitle || cur?.planTitle || plan.title).slice(0, 120);
    const cycleLabel = String(body.cycleShort || cur?.cycleShort || plan.cycleShort || '').slice(0, 30);
    const muscles = Array.isArray(body.primaryMuscles) && body.primaryMuscles.length
      ? body.primaryMuscles.join(', ')
      : (plan.primaryMuscles || []).join(', ');
    const sessionId = String(body.sessionId || cur?.sessionId || `fit_${todayWib()}_${plan.dayIdx}`).slice(0, 80);
    const detail = `Fitness ${cycleLabel ? `[${cycleLabel}] ` : ''}${title} (${actualMinutes} mnt, ${estCalories} kkal out)`;

    const savedSess = cur || { tanggal: todayWib(), dayIdx: plan.dayIdx, durationMin: plan.totalMinutes };
    savedSess.sessionId = sessionId;
    savedSess.status = 'completed';
    savedSess.planTitle = title;
    savedSess.cycleShort = cycleLabel;
    savedSess.completedAt = now;
    savedSess.actualMinutes = actualMinutes;
    savedSess.estCalories = estCalories;
    savedSess.updatedAt = now;
    await saveFitnessSession(savedSess);

    const st = await getDailyState();
    st.done.olahraga = true;
    st.done.fitness = true;
    st.olahragaDetail = detail;
    st.kaloriOut = Math.max(Number(st.kaloriOut || 0), 0);
    // Hindari double-count jika sessionId sama
    const kalLog = st.kaloriOutSessions && typeof st.kaloriOutSessions === 'object' ? st.kaloriOutSessions : {};
    kalLog[sessionId] = estCalories;
    st.kaloriOutSessions = kalLog;
    st.kaloriOut = Object.values(kalLog).reduce((a, b) => a + (Number(b) || 0), 0);
    await saveDailyState(st);

    const sheetRes = isSheetBridgeConfigured()
      ? await postSheetAction('sync_olahraga', {
          kind: 'fitness',
          detail,
          caloriesOut: estCalories,
          durationMin: actualMinutes,
          muscleFocus: muscles,
          sessionId,
        })
      : null;

    const rowNames = Array.isArray(sheetRes?.updated) && sheetRes.updated.length
      ? sheetRes.updated.map((u) => u.nama).join(', ')
      : '';
    const sheetNote = rowNames
      ? `✅ Baris RUTINITAS: *${escapeMd(rowNames)}* ➔ *HADIR*`
      : `📝 Tercatat di *OLAHRAGA_LOG* _(status FITNESS hari ini sudah ditandai selesai)_`;
    const kalSheetNote = sheetRes?.kaloriOutToday
      ? `🔥 *KALORI KELUAR* terupdate: *${sheetRes.kaloriOutToday} kkal* ${sheetRes?.kaloriOutCell?.written ? '(Dashboard Sheet tersinkron)' : '(tersimpan di KALORI_OUT_LOG)'}`
      : `🔥 *KALORI KELUAR* lokal: *${st.kaloriOut} kkal* (+${estCalories} kkal sesi ini)`;

    const msg = [
      `🏆 *ALHAMDULILLAH! FITNESS TUNTAS (${timeWib()} WIB)*`,
      `━━━━━━━━━━━━━━━━━━`,
      `💪 Program: *${escapeMd(title)}*${cycleLabel ? ` _(${escapeMd(cycleLabel)})_` : ''}`,
      `🎯 Otot Dilatih: *${escapeMd(muscles || 'Sesuai jadwal')}*`,
      `⏱️ Durasi: *${actualMinutes} menit*  •  Terbakar *~${estCalories} kkal*`,
      sheetNote,
      kalSheetNote,
      ``,
      `✨ *Manfaat Tercapai:* ${escapeMd(plan.benefit || plan.focus)}`,
      `💧 *Pemulihan:* Minum 1–2 gelas air putih bertahap (bantu buang asam urat & segarkan otot). Istirahat cukup!`,
    ].join('\n');

    if (tokOlahraga) {
      await sendMsg(tokOlahraga, msg);
    }
    if (tokUtama && tokUtama !== tokOlahraga) {
      await sendMsg(tokUtama, `🏅 *Sinkron Fitness + Kalori Out:* ${escapeMd(title)} (${actualMinutes} mnt, *+${estCalories} kkal*)\n${sheetNote}\n${kalSheetNote}`);
    }

    return res.status(200).json({
      ok: true,
      action,
      detail,
      actualMinutes,
      estCalories,
      kaloriOutToday: sheetRes?.kaloriOutToday || st.kaloriOut,
      kaloriOutCell: sheetRes?.kaloriOutCell || null,
      sheet: sheetRes,
    });
  }

  return res.status(400).json({ ok: false, error: 'Action tidak dikenal' });
}
