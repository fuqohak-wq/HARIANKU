import { FITNESS_PLANS, formatFitnessGuideTelegram, getFitnessPlanByDay } from './_lib/fitness-plan.js';
import { isSheetBridgeConfigured, postSheetAction } from './_lib/sheets.js';
import {
  buildOlahragaKeyboard,
  escapeMd,
  getAppBaseUrl,
  getBotToken,
  getDailyState,
  getFitnessSession,
  saveDailyState,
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
    const dayParam = req.query?.day ?? new URL(req.url || '/', 'http://localhost').searchParams.get('day');
    const todayPlan = getFitnessPlanByDay(dayParam !== null && dayParam !== undefined && dayParam !== '' ? Number(dayParam) : undefined);
    const session = await getFitnessSession();
    const daily = await getDailyState();
    return res.status(200).json({
      ok: true,
      tanggal: todayWib(),
      jam: timeWib(),
      fitnessDoneToday: Boolean(daily?.done?.fitness),
      todayPlan,
      plans: FITNESS_PLANS.map((p) => ({
        dayIdx: p.dayIdx,
        dayName: p.dayName,
        code: p.code,
        title: p.title,
        totalMinutes: p.totalMinutes,
        estCalories: p.estCalories,
      })),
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
  const plan = getFitnessPlanByDay(body.dayIdx);

  if (action === 'start') {
    const durationMin = Math.max(60, Math.round(Number(body.durationMin || plan.totalMinutes || 60)));
    const now = Date.now();
    const totalMs = durationMin * 60 * 1000;
    const session = {
      status: 'running',
      tanggal: todayWib(),
      dayIdx: plan.dayIdx,
      planCode: plan.code,
      planTitle: plan.title,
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

    if (tokOlahraga && body.notify !== false) {
      await sendMsg(
        tokOlahraga,
        [
          `⏱️ *SESI FITNESS DIMULAI (${timeWib()} WIB)*`,
          `🔥 Program: *${escapeMd(plan.title)}*`,
          `🎯 Target Durasi: *${durationMin} menit* (selesai pukul *${fmtWibTimeFromMs(session.endsAt)} WIB*)`,
          `📲 _Layar HP boleh dikunci! Countdown berjalan di latar belakang & bot akan memberi notifikasi di menit ke-${Math.round(durationMin / 2)} dan saat tuntas._`,
        ].join('\n'),
        {
          replyMarkup: {
            inline_keyboard: [
              ...(appUrl ? [[{ text: '📖 Buka Panduan Bergambar', url: `${appUrl.replace(/\/+$/, '')}/fitness.html?day=${plan.dayIdx}` }]] : []),
              [{ text: '✅ Selesai & Catat Fitness', callback_data: 'GYM_FINISH_60' }],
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
      Math.round(
        Number(body.elapsedMinutes) ||
          (cur?.startedAt ? (now - Number(cur.startedAt)) / 60000 : plan.totalMinutes)
      )
    );
    const estCalories = Math.round(Number(body.estCalories || cur?.estCalories || plan.estCalories || 400));
    const title = String(body.planTitle || cur?.planTitle || plan.title).slice(0, 120);
    const detail = `Fitness Home Gym: ${title} (${actualMinutes} mnt, ~${estCalories} kkal)`;

    if (cur) {
      cur.status = 'completed';
      cur.completedAt = now;
      cur.actualMinutes = actualMinutes;
      cur.updatedAt = now;
      await saveFitnessSession(cur);
    } else {
      await saveFitnessSession({
        status: 'completed',
        tanggal: todayWib(),
        dayIdx: plan.dayIdx,
        planTitle: title,
        durationMin: plan.totalMinutes,
        actualMinutes,
        estCalories,
        completedAt: now,
        updatedAt: now,
      });
    }

    const st = await getDailyState();
    st.done.olahraga = true;
    st.done.fitness = true;
    st.olahragaDetail = detail;
    await saveDailyState(st);

    const sheetRes = isSheetBridgeConfigured()
      ? await postSheetAction('sync_olahraga', { kind: 'fitness', detail })
      : null;

    const rowNames = Array.isArray(sheetRes?.updated) && sheetRes.updated.length
      ? sheetRes.updated.map((u) => u.nama).join(', ')
      : '';
    const sheetNote = rowNames
      ? `✅ Baris RUTINITAS: *${escapeMd(rowNames)}* ➔ *HADIR*`
      : `📝 Tercatat di *OLAHRAGA_LOG* _(status FITNESS hari ini sudah ditandai selesai)_`;

    const msg = [
      `🏆 *ALHAMDULILLAH! FITNESS TUNTAS (${timeWib()} WIB)*`,
      `━━━━━━━━━━━━━━━━━━`,
      `💪 Program: *${escapeMd(title)}*`,
      `⏱️ Durasi: *${actualMinutes} menit*  •  Estimasi *~${estCalories} kkal* terbakar`,
      sheetNote,
      ``,
      `💧 *Pesan Pemulihan:* Segera minum 1-2 gelas air putih bertahap (bantu buang asam urat & segarkan otot). Istirahat cukup & pilih lauk rendah purin/rendah santan setelah latihan!`,
    ].join('\n');

    if (tokOlahraga) {
      await sendMsg(tokOlahraga, msg);
    }
    if (tokUtama && tokUtama !== tokOlahraga) {
      await sendMsg(tokUtama, `🏅 *Sinkron Fitness Selesai:* ${escapeMd(title)} (${actualMinutes} mnt)\n${sheetNote}`);
    }

    return res.status(200).json({ ok: true, action, detail, actualMinutes, estCalories, sheet: sheetRes });
  }

  return res.status(400).json({ ok: false, error: 'Action tidak dikenal' });
}
