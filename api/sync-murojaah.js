import { isSheetBridgeConfigured, postSheetAction } from './_lib/sheets.js';
import {
  askGeminiCoach,
  claimDailySlot,
  escapeMd,
  getBotToken,
  getDailyState,
  getEnv,
  getLiveSnapshot,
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

  // Murojaah dicicil per slot (target 7 juz): tandai HANYA 1 baris per sesi/klik!
  if (action === 'sync_murojaah') {
    state.done.murojaah = true;
    if (summary) state.murojaahLog.push({ jam: timeWib(), note: summary });
    await saveDailyState(state);

    const rowIndex = parseInt(body.rowIndex || 0, 10) || 0;
    let sheetRes = null;
    if (isSheetBridgeConfigured()) {
      sheetRes = await postSheetAction('sync_murojaah', {
        rowIndex: rowIndex >= 2 ? rowIndex : undefined,
        summary: summary || 'Sesi Murojaah selesai',
      });
    }
    const rowNames = Array.isArray(sheetRes?.updated) && sheetRes.updated.length
      ? sheetRes.updated.map((u) => `${u.jam ? u.jam + ' ' : ''}${u.nama}`).join(', ')
      : '1 slot MUROJAAH berikutnya';
    const remNote = typeof sheetRes?.remaining === 'number'
      ? `\nSisa slot MUROJAAH hari ini: *${sheetRes.remaining}* (target 7 juz dicicil)`
      : '';
    if (tokUtama && body.notify !== false) {
      await sendMsg(tokUtama, `📖 *Sinkron Murojaah (${timeWib()} WIB)*\nHADIR: *${escapeMd(rowNames)}*${remNote}\n${escapeMd(summary || 'Sesi Murojaah selesai')}`);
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
    if (tokUtama && body.notify !== false) {
      const rowNames = Array.isArray(sheetRes?.updated) && sheetRes.updated.length
        ? sheetRes.updated.map((u) => u.nama).join(', ')
        : 'baris MEMBACA';
      await sendMsg(tokUtama, `📚 *Sinkron Membaca (${timeWib()} WIB)*\nHADIR: *${escapeMd(rowNames)}*\n${escapeMd(state.membacaDetail)}\n_Pengingat membaca hari ini otomatis selesai._`);
    }
    return res.status(200).json({ ok: true, action, tanggal: state.tanggal, sheet: sheetRes });
  }

  if (action === 'sync_menulis') {
    state.done.menulis = true;
    state.menulisDetail = summary || 'Menulis (Pidato & Tafsir)';
    await saveDailyState(state);
    const sheetRes = isSheetBridgeConfigured()
      ? await postSheetAction('sync_menulis', { summary: state.menulisDetail })
      : null;
    if (tokUtama && body.notify !== false) {
      const rowNames = Array.isArray(sheetRes?.updated) && sheetRes.updated.length
        ? sheetRes.updated.map((u) => u.nama).join(', ')
        : 'baris MENULIS';
      await sendMsg(tokUtama, `✍️ *Sinkron Menulis (${timeWib()} WIB)*\nHADIR: *${escapeMd(rowNames)}*\n${escapeMd(state.menulisDetail)}\n_Pengingat menulis hari ini otomatis selesai._`);
    }
    return res.status(200).json({ ok: true, action, tanggal: state.tanggal, sheet: sheetRes });
  }

  if (action === 'sync_english') {
    state.done.english = true;
    state.englishDetail = summary || 'Belajar Bahasa Inggris';
    await saveDailyState(state);
    const sheetRes = isSheetBridgeConfigured()
      ? await postSheetAction('sync_english', { summary: state.englishDetail })
      : null;
    if (tokUtama && body.notify !== false) {
      const rowNames = Array.isArray(sheetRes?.updated) && sheetRes.updated.length
        ? sheetRes.updated.map((u) => u.nama).join(', ')
        : 'baris BAHASA INGGRIS';
      await sendMsg(tokUtama, `🇬🇧 *Sinkron English (${timeWib()} WIB)*\nHADIR: *${escapeMd(rowNames)}*\n${escapeMd(state.englishDetail)}\n_Otomatis hilang dari daftar aktivitas belum selesai._`);
    }
    return res.status(200).json({ ok: true, action, tanggal: state.tanggal, sheet: sheetRes });
  }

  if (action === 'sync_makan') {
    const foodName = String(body.foodName || summary || 'Makanan').trim().slice(0, 160);
    const kalori = Math.round(Number(body.kalori || 0));
    const protein = Number(body.protein || 0);
    const karbo = Number(body.karbo || 0);
    const lemak = Number(body.lemak || 0);
    const lemakJenuh = Number(body.lemakJenuh || 0);
    const natrium = Math.round(Number(body.natrium || 0));
    const gula = Number(body.gula || 0);

    const lowFood = foodName.toLowerCase();
    const purinTriggers = ['rendang', 'entog', 'bebek', 'jeroan', 'hati', 'ampela', 'usus', 'babat', 'paru', 'sarden', 'udang', 'cumi', 'kerang', 'kepiting', 'kacang', 'emping', 'melinjo', 'kambing', 'sapi', 'kaldu', 'kikil', 'otak'].filter((w) => lowFood.includes(w));
    const cholTriggers = ['santan', 'goreng', 'keju', 'mentega', 'margarin', 'kulit', 'kuning telur', 'gulai', 'rendang', 'entog', 'bebek', 'kambing', 'jeroan', 'lemak', 'susu full', 'krim'].filter((w) => lowFood.includes(w));

    const snap = await getLiveSnapshot();
    const kalMasuk = Math.max(snap.kaloriMasuk || 0, kalori);
    const kalKeluar = Number(snap.kaloriKeluar || 0);
    const olahragaStatus = snap.olahragaDone ? 'SUDAH olahraga hari ini' : 'BELUM olahraga hari ini';
    const selisih = kalMasuk - kalKeluar;

    const apiKey = getEnv('GEMINI_API_KEY');
    const purinLabel = purinTriggers.length ? `RISIKO TINGGI (${purinTriggers.join(', ')})` : 'Relatif rendah/normal';
    const cholLabel = (cholTriggers.length || lemakJenuh >= 7 || lemak >= 22)
      ? `PERLU WASPADA (${cholTriggers.length ? cholTriggers.join(', ') + '; ' : ''}lemak ${lemak}g, jenuh ${lemakJenuh}g)`
      : 'Terkendali';

    let advice = '';
    if (apiKey) {
      const prompt = [
        'Kamu adalah coach gizi & kebugaran pribadi Mas Fuqohak yang tegas, jujur, ramah, dan memotivasi.',
        'PENTING: Mas Fuqohak memiliki riwayat ASAM URAT TINGGI dan KOLESTEROL TINGGI.',
        'Tulis analisis & nasehat singkat maksimal 4 kalimat dalam Bahasa Indonesia alami (tanpa salam panjang, tanpa markdown berat).',
        'Wajib bahas: (1) risiko purin/asam urat & kolesterol/lemak jenuh dari makanan ini, (2) bandingkan dengan olahraga/kalori terbakar hari ini — tegur halus tapi menohok jika berani makan berat padahal belum/kurang olahraga, (3) 1 aksi praktis setelah makan (mis. minum air putih hangat, jalan kaki, atau hindari makanan pemicu berikutnya).',
        `Data makanan baru dicatat pukul ${timeWib()} WIB:`,
        `- Menu: ${foodName}`,
        `- Gizi porsi ini: ${kalori} kkal, Protein ${protein}g, Karbo ${karbo}g, Lemak ${lemak}g, Lemak Jenuh ${lemakJenuh}g, Natrium ${natrium}mg, Gula ${gula}g`,
        `- Deteksi awal Asam Urat/Purin: ${purinLabel}`,
        `- Deteksi awal Kolesterol: ${cholLabel}`,
        `- Status olahraga hari ini: ${olahragaStatus} (kalori terbakar tercatat: ${kalKeluar} kkal)`,
        `- Estimasi kalori masuk hari ini: ${kalMasuk} kkal (surplus vs bakar: ${selisih} kkal)`,
      ].join('\n');
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.7, maxOutputTokens: 280 },
            }),
          }
        );
        const json = await resp.json();
        const out = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (out && typeof out === 'string') advice = out.trim();
      } catch {}
    }

    if (!advice) {
      const warnParts = [];
      if (purinTriggers.length) warnParts.push(`Waspada asam urat karena mengandung ${purinTriggers.join(', ')}.`);
      if (cholTriggers.length || lemakJenuh >= 7 || lemak >= 22) warnParts.push(`Waspada kolesterol (lemak ${lemak}g, jenuh ${lemakJenuh}g).`);
      if (!warnParts.length) warnParts.push('Komposisi terlihat cukup aman untuk asam urat dan kolesterol bila porsinya wajar.');
      const gymCompare = kalKeluar < 250 && kalori >= 450
        ? `Padahal olahraga baru membakar ${kalKeluar} kkal (${olahragaStatus}) sedangkan masuk ${kalori} kkal — yuk tebus dengan jalan cepat 25–30 menit dan banyak minum air putih!`
        : `Kalori terbakar tercatat ${kalKeluar} kkal (${olahragaStatus}) dibanding asupan ${kalMasuk} kkal; jaga minum air putih untuk bantu buang purin.`;
      advice = `${warnParts.join(' ')} ${gymCompare}`;
    }

    const tokFitnes = getBotToken('olahraga') || tokUtama;
    const riskBadge = (purinTriggers.length || cholTriggers.length || lemakJenuh >= 7 || lemak >= 22) ? '⚠️' : '✅';
    let tgRes = null;
    if (tokFitnes) {
      tgRes = await sendMsg(
        tokFitnes,
        [
          `${riskBadge} *EVALUASI MAKAN & KESEHATAN (${timeWib()} WIB)*`,
          `🍽 *${escapeMd(foodName)}*`,
          `• Porsi ini: *${kalori} kkal* | P *${protein}g* • K *${karbo}g* • L *${lemak}g* (Jenuh *${lemakJenuh}g*)`,
          `• Asam Urat/Purin: *${escapeMd(purinLabel)}*`,
          `• Kolesterol: *${escapeMd(cholLabel)}*`,
          `• Bakar vs Masuk: *${kalKeluar} kkal* terbakar vs *${kalMasuk} kkal* masuk (${snap.olahragaDone ? 'Sudah' : 'Belum'} olahraga)`,
          '',
          `🩺 *Nasehat Gizi & Fitness:*`,
          escapeMd(advice),
        ].join('\n'),
        {
          replyMarkup: snap.olahragaDone ? undefined : {
            inline_keyboard: [
              [{ text: '🏋️ Fitness / Gym', callback_data: 'GYM_FITNESS' }],
              [{ text: '🚴 Sepedaan', callback_data: 'GYM_SEPEDA' }],
              [{ text: '🚶 Jalan Kaki', callback_data: 'GYM_JALAN' }],
            ],
          },
        }
      );
    }

    return res.status(200).json({ ok: true, action, advice, purinTriggers, cholTriggers, kaloriKeluar: kalKeluar, kaloriMasuk: kalMasuk, olahragaDone: snap.olahragaDone, tgOk: Boolean(tgRes?.ok) });
  }

  if (action === 'sync_olahraga') {
    state.done.olahraga = true;
    const kind = String(body.kind || '').toLowerCase();
    if (kind === 'fitness') state.done.fitness = true;
    state.olahragaDetail = summary || (kind === 'sepeda' ? 'Sepedaan' : kind === 'jalan' ? 'Jalan Kaki' : 'Fitness / Gym');
    await saveDailyState(state);
    const sheetRes = isSheetBridgeConfigured()
      ? await postSheetAction('sync_olahraga', { detail: state.olahragaDetail, kind })
      : null;
    const rowNames = Array.isArray(sheetRes?.updated) && sheetRes.updated.length
      ? sheetRes.updated.map((u) => u.nama).join(', ')
      : '';
    const alreadyNames = Array.isArray(sheetRes?.alreadyDone) && sheetRes.alreadyDone.length
      ? sheetRes.alreadyDone.map((u) => u.nama).join(', ')
      : '';
    let note = '';
    if (rowNames) {
      note = `HADIR: *${escapeMd(rowNames)}*`;
    } else if (sheetRes?.alreadyHadir && alreadyNames) {
      note = `Sudah HADIR: *${escapeMd(alreadyNames)}*`;
    } else if (kind === 'jalan') {
      note = `Tercatat di *OLAHRAGA_LOG* _(baris JALAN KAKI 5000 LANGKAH belum tertandai — pastikan Code.gs terbaru sudah di-deploy ulang)_`;
    } else {
      note = `Tercatat di *OLAHRAGA_LOG* _(baris FITNES tidak ikut ditandai)_`;
    }
    if (tokUtama) {
      await sendMsg(tokUtama, `🏋️ *Sinkron Olahraga (${timeWib()} WIB)*\n${escapeMd(state.olahragaDetail)}\n${note}`);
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
    const isReset = body.reset === true;
    const total = Math.max(0, parseInt(body.total || 0, 10) || 0);
    const bothComplete = !isReset && body.bothComplete === true;
    const istighfar = bothComplete
      ? Math.max(1000, parseInt(body.istighfar || 0, 10) || 0)
      : Math.max(0, parseInt(body.istighfar || 0, 10) || 0);
    const sholawat = bothComplete
      ? Math.max(1000, parseInt(body.sholawat || 0, 10) || 0)
      : Math.max(0, parseInt(body.sholawat || 0, 10) || 0);

    const nowTs = Date.now();
    if (isReset) {
      state.wiridIstighfar = istighfar;
      state.wiridSholawat = sholawat;
      state.zikir = Math.max(total, istighfar, sholawat);
      state.wiridResetAt = nowTs;
      state.wiridUpdatedAt = nowTs;
      state.done.wirid = state.wiridIstighfar >= 1000 || state.wiridSholawat >= 1000 || state.zikir >= 1000;
    } else {
      state.wiridIstighfar = Math.max(state.wiridIstighfar || 0, istighfar);
      state.wiridSholawat = Math.max(state.wiridSholawat || 0, sholawat);
      state.zikir = Math.max(state.zikir || 0, total, state.wiridIstighfar, state.wiridSholawat);
      state.wiridUpdatedAt = nowTs;
      if (state.wiridIstighfar >= 1000 || state.wiridSholawat >= 1000 || state.zikir >= 1000) {
        state.done.wirid = true;
      }
    }
    const completedNow = !isReset && (state.wiridIstighfar >= 1000 || state.wiridSholawat >= 1000 || state.zikir >= 1000);
    await saveDailyState(state);

    const sheetRes = isSheetBridgeConfigured()
      ? await postSheetAction('sync_wiridan', {
          total: state.zikir,
          istighfar: state.wiridIstighfar,
          sholawat: state.wiridSholawat,
          bothComplete,
          reset: isReset,
          label: String(body.label || 'Web').slice(0, 40),
        })
      : null;

    if (completedNow && tokUtama && body.notify !== false) {
      const firstNotif = await claimDailySlot('wirid_done_tg');
      if (firstNotif) {
        await sendMsg(
          tokUtama,
          `📿 *Wiridan Tuntas (${timeWib()} WIB)*\n• Istighfar: *${state.wiridIstighfar.toLocaleString('id-ID')}/1.000*\n• Sholawat: *${state.wiridSholawat.toLocaleString('id-ID')}/1.000*\n✅ *ZIKIR HARIAN ➔ HADIR* (otomatis tercentang di Telegram & Sheet)`
        );
      }
    }
    return res.status(200).json({
      ok: true,
      action,
      reset: isReset,
      total: state.zikir,
      istighfar: state.wiridIstighfar,
      sholawat: state.wiridSholawat,
      wiridResetAt: state.wiridResetAt || 0,
      wiridUpdatedAt: state.wiridUpdatedAt || nowTs,
      completed: completedNow,
      sheet: sheetRes,
    });
  }

  if (action === 'sync_hp') {
    const delta = Math.max(0, Math.round(Number(body.delta || 0)));
    const source = String(body.source || (delta > 0 ? 'macrodroid' : 'manual')).slice(0, 40);
    // Web tracker produktif tidak boleh dihitung sebagai waktu bermain HP
    if (source === 'web-auto' && !body.requestAdvice) {
      return res.status(200).json({
        ok: true,
        action,
        ignored: true,
        minutes: Number(state.hpMinutes) || 0,
        reason: 'Membuka web tracker produktif tidak dihitung sebagai waktu bermain HP.',
      });
    }
    const minutes = delta > 0
      ? Math.max(0, (Number(state.hpMinutes) || 0) + delta)
      : (source === 'web-auto'
        ? Math.max(0, Number(state.hpMinutes) || 0)
        : Math.max(Number(state.hpMinutes) || 0, Math.round(Number(body.minutes || 0))));
    state.hpMinutes = minutes;

    let sheetRes = null;
    if (isSheetBridgeConfigured() && source !== 'web-auto') {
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
