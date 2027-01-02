import crypto from 'crypto';
import { fetchSheetStatus, isSheetBridgeConfigured } from './sheets.js';

const FALLBACK_ROUTINE_ITEMS = [
  { row: 1, jam: '04:30', kegiatan: 'Shalat Subuh & Murojaah', status: 'BELUM' },
  { row: 2, jam: '05:00', kegiatan: 'Olahraga Pagi & Fitnes', status: 'BELUM' },
  { row: 3, jam: '06:40', kegiatan: 'Murojaah Al-Qur\'an', status: 'BELUM' },
  { row: 4, jam: '18:30', kegiatan: 'Membaca & Menulis', status: 'BELUM' },
  { row: 5, jam: '', kegiatan: 'Zikir Harian', status: 'BELUM' },
  { row: 6, jam: '', kegiatan: 'Sedekah', status: 'BELUM' },
];

export function todayWib() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function timeWib() {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

export function currentWibMinutes() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date()).split(':');
  return (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
}

export function parseStartMinutes(jamRange) {
  const m = String(jamRange || '').match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function getEnv(name) {
  return String(process.env[name] || '').trim();
}

export function getBotToken(botKey) {
  if (botKey === 'murojaah') return getEnv('TELEGRAM_TOKEN_MUROJAAH');
  if (botKey === 'olahraga') return getEnv('TELEGRAM_TOKEN_OLAHRAGA');
  return getEnv('TELEGRAM_TOKEN_UTAMA');
}

export function safeEqual(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (!sa || !sb) return false;
  const ba = Buffer.from(sa);
  const bb = Buffer.from(sb);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function verifyBearerCron(req) {
  const expected = getEnv('CRON_SECRET');
  if (!expected) return { ok: false, status: 503, error: 'CRON_SECRET belum diatur di Vercel Environment Variables.' };
  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!safeEqual(token, expected)) return { ok: false, status: 401, error: 'Unauthorized' };
  return { ok: true };
}

export function escapeMd(text) {
  return String(text || '').replace(/([_*`\[])/g, '\\$1');
}

// Optional persistent store via Upstash Redis REST API (free tier on Vercel Storage)
function hasRedis() {
  return Boolean(getEnv('UPSTASH_REDIS_REST_URL') && getEnv('UPSTASH_REDIS_REST_TOKEN'));
}

async function redisCmd(commandArgs) {
  if (!hasRedis()) return null;
  const url = getEnv('UPSTASH_REDIS_REST_URL').replace(/\/+$/, '');
  const tok = getEnv('UPSTASH_REDIS_REST_TOKEN');
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tok}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commandArgs),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    return data ? data.result : null;
  } catch {
    return null;
  }
}

export async function claimDailySlot(slotKey) {
  if (!hasRedis()) return true;
  const res = await redisCmd(['SET', `tracker:sent:${todayWib()}:${slotKey}`, '1', 'EX', String(60 * 60 * 24), 'NX']);
  return res === 'OK';
}

export async function getDailyState(dateKey = todayWib()) {
  const fallback = {
    tanggal: dateKey,
    done: {},
    minum: 0,
    zikir: 0,
    wiridIstighfar: 0,
    wiridSholawat: 0,
    hpMinutes: 0,
    hpWarnedLevels: [],
    murojaahLog: [],
    olahragaDetail: '',
    membacaDetail: '',
    updatedAt: Date.now(),
  };
  const raw = await redisCmd(['GET', `tracker:day:${dateKey}`]);
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      ...fallback,
      ...parsed,
      done: parsed.done || {},
      hpWarnedLevels: Array.isArray(parsed.hpWarnedLevels) ? parsed.hpWarnedLevels : [],
      murojaahLog: Array.isArray(parsed.murojaahLog) ? parsed.murojaahLog : [],
    };
  } catch {
    return fallback;
  }
}

export async function saveDailyState(state) {
  const dateKey = state.tanggal || todayWib();
  state.updatedAt = Date.now();
  await redisCmd(['SET', `tracker:day:${dateKey}`, JSON.stringify(state), 'EX', String(60 * 60 * 24 * 14)]);
  return state;
}

export function isRedisConfigured() {
  return hasRedis();
}

export function getAppBaseUrl() {
  const explicit = getEnv('APP_URL');
  if (explicit && /^https?:\/\//i.test(explicit)) return explicit.replace(/\/+$/, '');
  const vercelUrl = getEnv('VERCEL_URL');
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`;
  return '';
}

export async function getFitnessSession(dateKey = todayWib()) {
  const raw = await redisCmd(['GET', `tracker:fitness_session:${dateKey}`]);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveFitnessSession(session, dateKey = todayWib()) {
  if (!session || typeof session !== 'object') return null;
  session.tanggal = session.tanggal || dateKey;
  session.updatedAt = Date.now();
  await redisCmd(['SET', `tracker:fitness_session:${dateKey}`, JSON.stringify(session), 'EX', String(60 * 60 * 24 * 3)]);
  return session;
}

export async function clearFitnessSession(dateKey = todayWib()) {
  await redisCmd(['DEL', `tracker:fitness_session:${dateKey}`]);
}

export async function getFitnessConfig() {
  if (!hasRedis()) return null;
  const raw = await redisCmd(['GET', 'tracker:fitness_config']);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveFitnessConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') return null;
  cfg.updatedAt = Date.now();
  if (hasRedis()) {
    await redisCmd(['SET', 'tracker:fitness_config', JSON.stringify(cfg)]);
  }
  return cfg;
}

export async function clearFitnessConfig() {
  if (hasRedis()) {
    await redisCmd(['DEL', 'tracker:fitness_config']);
  }
}

export async function getRamadanOverride() {
  if (!hasRedis()) return 'auto';
  const val = await redisCmd(['GET', 'tracker:ramadan_override']);
  return val === 'on' || val === 'off' ? val : 'auto';
}

export async function setRamadanOverride(mode) {
  const norm = mode === 'on' || mode === 'off' ? mode : 'auto';
  if (hasRedis()) {
    await redisCmd(['SET', 'tracker:ramadan_override', norm]);
  }
  return norm;
}

export async function setPendingInputMode(chatId, mode) {
  if (!hasRedis() || !chatId) return;
  const key = `tracker:pending_input:${String(chatId)}`;
  if (!mode) {
    await redisCmd(['DEL', key]);
    return;
  }
  await redisCmd(['SET', key, String(mode), 'EX', String(60 * 10)]);
}

export async function getPendingInputMode(chatId) {
  if (!hasRedis() || !chatId) return '';
  const val = await redisCmd(['GET', `tracker:pending_input:${String(chatId)}`]);
  return ['tugas', 'kampus', 'ceramah', 'besok'].includes(val) ? val : '';
}

export async function clearPendingInputMode(chatId) {
  if (!hasRedis() || !chatId) return;
  await redisCmd(['DEL', `tracker:pending_input:${String(chatId)}`]);
}

export function detectHijriMonthWib() {
  try {
    const mStr = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      timeZone: 'Asia/Jakarta',
      month: 'numeric',
    }).format(new Date());
    const n = parseInt(mStr, 10);
    if (Number.isFinite(n) && n >= 1 && n <= 12) return n;
  } catch {}
  try {
    const mStr = new Intl.DateTimeFormat('en-u-ca-islamic', {
      timeZone: 'Asia/Jakarta',
      month: 'numeric',
    }).format(new Date());
    const n = parseInt(mStr, 10);
    if (Number.isFinite(n) && n >= 1 && n <= 12) return n;
  } catch {}
  return null;
}

export async function isRamadanNow() {
  if (getEnv('FORCE_RAMADAN') === '1') return { active: true, source: 'env' };
  const override = await getRamadanOverride();
  if (override === 'on') return { active: true, source: 'manual_on' };
  if (override === 'off') return { active: false, source: 'manual_off' };
  const hijriMonth = detectHijriMonthWib();
  return { active: hijriMonth === 9, source: 'hijri_auto', hijriMonth };
}

export function getWaterScheduleSlots(ramadanActive) {
  if (ramadanActive) {
    // 10 gelas di luar jam puasa (buka 18:10 s/d sebelum imsak 04:10 WIB)
    return [
      { idx: 1, min: 18 * 60 + 10, label: '18:10 (Buka)' },
      { idx: 2, min: 18 * 60 + 45, label: '18:45 (Pasca Maghrib)' },
      { idx: 3, min: 19 * 60 + 30, label: '19:30 (Sebelum Tarawih)' },
      { idx: 4, min: 20 * 60 + 30, label: '20:30 (Pasca Isya)' },
      { idx: 5, min: 21 * 60 + 30, label: '21:30 (Malam)' },
      { idx: 6, min: 22 * 60 + 30, label: '22:30 (Sebelum Tidur)' },
      { idx: 7, min: 2 * 60 + 45, label: '02:45 (Bangun Sahur)' },
      { idx: 8, min: 3 * 60 + 15, label: '03:15 (Sahur)' },
      { idx: 9, min: 3 * 60 + 45, label: '03:45 (Sahur)' },
      { idx: 10, min: 4 * 60 + 10, label: '04:10 (Jelang Imsak)' },
    ];
  }
  // 10 gelas di siang hari 06:00 s/d 17:15 WIB (malam lega, tidak ngompol)
  return [
    { idx: 1, min: 6 * 60, label: '06:00' },
    { idx: 2, min: 7 * 60 + 15, label: '07:15' },
    { idx: 3, min: 8 * 60 + 30, label: '08:30' },
    { idx: 4, min: 9 * 60 + 45, label: '09:45' },
    { idx: 5, min: 11 * 60, label: '11:00' },
    { idx: 6, min: 12 * 60 + 15, label: '12:15' },
    { idx: 7, min: 13 * 60 + 30, label: '13:30' },
    { idx: 8, min: 14 * 60 + 45, label: '14:45' },
    { idx: 9, min: 16 * 60, label: '16:00' },
    { idx: 10, min: 17 * 60 + 15, label: '17:15' },
  ];
}

export function getPendingMurojaahRows(snap) {
  return (snap?.belum || []).filter((r) => /murojaah|murajaah/i.test(String(r.kegiatan || '')));
}

export function buildMurojaahKeyboard(snap) {
  const pending = getPendingMurojaahRows(snap);
  if (pending.length === 0) return [];
  return pending.map((item) => {
    const jamPrefix = item.jam ? `${item.jam.split('-')[0].trim()} ` : '';
    return [{
      text: `✅ ${jamPrefix}${String(item.kegiatan || 'Murojaah').slice(0, 30)}`.trim(),
      callback_data: `MUR_ROW_${item.row}`,
    }];
  });
}

export function buildOlahragaKeyboard(opts = {}) {
  const baseUrl = getAppBaseUrl();
  const daySuffix = Number.isFinite(Number(opts.dayIdx)) ? `?day=${Number(opts.dayIdx)}` : '';
  const rows = [];
  if (baseUrl) {
    rows.push([{ text: '▶️ Panduan Bergambar & Timer 60m', url: `${baseUrl}/fitness.html${daySuffix}` }]);
  }
  rows.push([
    { text: '📋 Kirim Panduan 60m', callback_data: 'GYM_GUIDE' },
    { text: '⏱️ Mulai Countdown', callback_data: 'GYM_START' },
  ]);
  rows.push([{ text: '✅ Selesai Fitness / Gym', callback_data: 'GYM_FITNESS' }]);
  rows.push([
    { text: '🚴 Sepedaan', callback_data: 'GYM_SEPEDA' },
    { text: '🚶 Jalan Kaki', callback_data: 'GYM_JALAN' },
  ]);
  rows.push([{ text: '⏭️ Belum / Nanti', callback_data: 'GYM_SKIP' }]);
  return rows;
}

export function mainReplyKeyboard() {
  return {
    keyboard: [
      [
        { text: '📋 Cek' },
        { text: '📊 Rekap' },
        { text: '📌 Agenda' },
        { text: '🧠 AI' },
        { text: '📿 Wirid' },
      ],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

export function botCommands() {
  return [
    { command: 'menu', description: 'Daftar rutinitas belum selesai' },
    { command: 'rekap', description: 'Rekap progres harian' },
    { command: 'agenda', description: 'Lihat tugas, ceramah & kampus' },
    { command: 'nasehat', description: 'Evaluasi & nasehat AI lengkap' },
    { command: 'wirid', description: 'Catat atau cek wiridan' },
    { command: 'hp', description: 'Cek batas pemakaian HP' },
    { command: 'tambah_tugas', description: 'Tambah tugas baru' },
    { command: 'tambah_kampus', description: 'Tambah agenda kampus' },
    { command: 'tambah_ceramah', description: 'Tambah jadwal ceramah' },
    { command: 'besok', description: 'Tulis agenda besok' },
    { command: 'ramadan', description: 'Mode pengingat minum Ramadan' },
  ];
}

/**
 * Ambil data live langsung dari Google Sheet (RUTINITAS, DASHBOARD, MINUM_LOG, TUGAS, CERAMAH, KAMPUS).
 * Jika SHEETS_BRIDGE_URL belum diisi, otomatis fallback ke state Redis sementara.
 */
export async function getLiveSnapshot() {
  if (isSheetBridgeConfigured()) {
    const live = await fetchSheetStatus();
    if (live && live.ok) {
      const tugas = Array.isArray(live.tugas) ? live.tugas : [];
      const ceramah = Array.isArray(live.ceramah) ? live.ceramah : [];
      const kampus = Array.isArray(live.kampus) ? live.kampus : [];
      return {
        fromSheet: true,
        tanggal: live.tanggal || todayWib(),
        total: Number(live.total || 0),
        hadir: Number(live.hadir || 0),
        rows: Array.isArray(live.rows) ? live.rows : [],
        belum: Array.isArray(live.belum) ? live.belum : [],
        minum: Number(live.minum || 0),
        moodScore: Number(live.moodScore || 0),
        moodStatus: (() => {
          const score = Number(live.moodScore || 0);
          const raw = String(live.moodStatus || 'STABIL').trim().toUpperCase();
          if (score >= 85 && raw === 'STABIL') return 'OPTIMAL';
          if (score >= 70 && raw === 'STABIL') return 'SEMANGAT';
          return raw;
        })(),
        hpMinutes: Number(live.hpMinutes || 0),
        wiridTotal: Number(live.wiridTotal || 0),
        wiridIstighfar: Number(live.wiridIstighfar || 0),
        wiridSholawat: Number(live.wiridSholawat || 0),
        zikirDone: (Array.isArray(live.rows) ? live.rows : []).some((r) => /(zikir|dzikir|wirid)/i.test(r.kegiatan) && r.status === 'HADIR'),
        kaloriMasuk: Number(live.kaloriMasuk || 0),
        kaloriKeluar: Number(live.kaloriKeluar || 0),
        olahragaDone: (Array.isArray(live.rows) ? live.rows : []).some((r) => /olahraga|fitness|fitnes|gym/i.test(r.kegiatan) && r.status === 'HADIR'),
        tugasCount: Number(live.tugasCount ?? tugas.length),
        ceramahCount: Number(live.ceramahCount ?? ceramah.length),
        kampusCount: Number(live.kampusCount ?? kampus.length),
        tugas,
        ceramah,
        kampus,
      };
    }
  }
  const st = await getDailyState();
  const rows = FALLBACK_ROUTINE_ITEMS.map((it) => ({
    ...it,
    status: st.done[`row_${it.row}`] ? 'HADIR' : 'BELUM',
  }));
  const belum = rows.filter((r) => r.status !== 'HADIR');
  return {
    fromSheet: false,
    tanggal: st.tanggal,
    total: rows.length,
    hadir: rows.length - belum.length,
    rows,
    belum,
    minum: st.minum || 0,
    moodScore: 0,
    moodStatus: 'STABIL',
    hpMinutes: st.hpMinutes || 0,
    wiridTotal: st.zikir || 0,
    wiridIstighfar: st.wiridIstighfar || 0,
    wiridSholawat: st.wiridSholawat || 0,
    zikirDone: Boolean(st.done?.wirid || st.wiridIstighfar >= 1000 || st.wiridSholawat >= 1000),
    kaloriMasuk: 0,
    kaloriKeluar: 0,
    olahragaDone: Boolean(st.done?.olahraga),
    tugasCount: 0,
    ceramahCount: 0,
    kampusCount: 0,
    tugas: [],
    ceramah: [],
    kampus: [],
  };
}

export function buildMenuKeyboardFromSnapshot(snap) {
  const rows = [];
  for (const item of snap.belum || []) {
    const jamPrefix = item.jam ? `${item.jam.split('-')[0].trim()} ` : '';
    const label = `${jamPrefix}${String(item.kegiatan || '').slice(0, 30)}`.trim();
    rows.push([{ text: `✅ ${label}`, callback_data: `DONE_ROW_${item.row}` }]);
  }
  if ((snap.minum || 0) < 10) {
    rows.push([{ text: `🚰 +1 Gelas Minum (${snap.minum || 0}/10)`, callback_data: 'DONE_MINUM' }]);
  }
  return rows;
}

export function buildRekapFromSnapshot(snap) {
  const moodLine = snap.moodScore > 0
    ? `• Mood (DASHBOARD): *${snap.moodScore}* (${escapeMd(snap.moodStatus)})`
    : `• Mood: *${escapeMd(snap.moodStatus)}*`;
  return [
    `📊 *REKAP HARIAN (${snap.tanggal})*`,
    `• Rutinitas: *${snap.hadir}/${snap.total}* HADIR`,
    `• Minum: *${snap.minum || 0}/10* gelas`,
    `• Wiridan: *${Number(snap.wiridTotal || 0).toLocaleString('id-ID')}* kali`,
    `• Pembatasan HP: *${snap.hpMinutes || 0} menit*`,
    `• Tugas tertunda: *${snap.tugasCount || 0}*`,
    `• Jadwal ceramah: *${snap.ceramahCount || 0}*`,
    `• Agenda kampus: *${snap.kampusCount || 0}*`,
    moodLine,
  ].join('\n');
}

export function buildAgendaFromSnapshot(snap) {
  const lines = [`📌 *AGENDA & TUGAS BELUM SELESAI (${snap.tanggal})*`];

  lines.push('');
  lines.push(`*📝 Tugas Tertunda (${snap.tugasCount || 0}):*`);
  if ((snap.tugas || []).length === 0) {
    lines.push('  ✅ Tidak ada tugas tertunda.');
  } else {
    for (const t of snap.tugas.slice(0, 8)) {
      const dl = t.deadline ? ` (${escapeMd(t.deadline)})` : '';
      lines.push(`  • ${escapeMd(t.tugas)}${dl}`);
    }
  }

  lines.push('');
  lines.push(`*🎤 Jadwal Ceramah (${snap.ceramahCount || 0}):*`);
  if ((snap.ceramah || []).length === 0) {
    lines.push('  ✅ Belum ada jadwal ceramah terdekat.');
  } else {
    for (const c of snap.ceramah.slice(0, 6)) {
      const when = [c.tanggal, c.jam].filter(Boolean).join(' ');
      const place = c.tempat ? ` — 📍 ${escapeMd(c.tempat)}` : '';
      lines.push(`  • *${escapeMd(when || '-')}*: ${escapeMd(c.tema)}${place}`);
    }
  }

  lines.push('');
  lines.push(`*🎓 Tugas / Jadwal Kampus (${snap.kampusCount || 0}):*`);
  if ((snap.kampus || []).length === 0) {
    lines.push('  ✅ Tidak ada agenda kampus tertunda.');
  } else {
    for (const k of snap.kampus.slice(0, 6)) {
      const when = [k.tanggal, k.jam].filter(Boolean).join(' ');
      const place = k.tempat ? ` — 📍 ${escapeMd(k.tempat)}` : '';
      lines.push(`  • *${escapeMd(when || '-')}*: ${escapeMd(k.kegiatan)}${place}`);
    }
  }

  const inlineButtons = (snap.tugas || []).slice(0, 5).map((t) => ([{
    text: `✅ Selesai: ${String(t.tugas || '').slice(0, 28)}`,
    callback_data: `TUGAS_DONE_${t.row}`,
  }]));
  inlineButtons.push([
    { text: '📝 + Tugas', callback_data: 'ADD_TUGAS' },
    { text: '🎓 + Kampus', callback_data: 'ADD_KAMPUS' },
    { text: '🎤 + Ceramah', callback_data: 'ADD_CERAMAH' },
  ]);

  return { text: lines.join('\n'), inlineButtons };
}

export async function generateFullNasehatAI(snap, fokus = 'harian') {
  const apiKey = getEnv('GEMINI_API_KEY');
  const jam = timeWib();
  const topTugas = (snap.tugas || []).slice(0, 5).map((t) => t.tugas + (t.deadline ? ` (${t.deadline})` : '')).join('; ') || 'tidak ada';
  const topCeramah = (snap.ceramah || []).slice(0, 3).map((c) => `${c.tanggal || ''} ${c.jam || ''} ${c.tema} ${c.tempat || ''}`.trim()).join('; ') || 'tidak ada';
  const topKampus = (snap.kampus || []).slice(0, 3).map((k) => `${k.tanggal || ''} ${k.jam || ''} ${k.kegiatan}`.trim()).join('; ') || 'tidak ada';

  const fallback = [
    `📊 *Evaluasi*: Rutinitas ${snap.hadir}/${snap.total} HADIR, mood ${snap.moodScore || '-'} (${snap.moodStatus}), minum ${snap.minum}/10 gelas, wirid ${Number(snap.wiridTotal || 0).toLocaleString('id-ID')}x, HP ${snap.hpMinutes} mnt.`,
    `🎯 *Fokus Hari Ini*: ${snap.tugasCount > 0 ? `Tuntaskan 1 prioritas dari ${snap.tugasCount} tugas tertunda agar beban pikiran langsung ringan.` : 'Jaga momentum terbaikmu dengan menutup target utama sebelum malam.'}`,
    `💰 *Keuangan*: Utamakan disiplin arus kas—bedakan kebutuhan produktif dan keinginan sesaat agar rezeki makin lapang & berkah.`,
    `💼 *Pekerjaan & Dakwah*: ${snap.ceramahCount > 0 || snap.kampusCount > 0 ? `Siapkan ${snap.ceramahCount} jadwal ceramah & ${snap.kampusCount} agenda kampus lebih awal supaya tampil tenang dan tajam.` : 'Cicil karya menulis atau riset minimal 20 menit hari ini untuk tabungan jangka panjang.'}`,
    `❤️ *Asmara & Relasi*: Luangkan sapaan tulus dan dengarkan tanpa tergesa; kedekatan dengan pasangan/orang tersayang adalah penguat energi terbaik.`,
    `🕌 *Spiritual*: Jaga shalat berjamaah, murojaah, dan istighfar—hati yang tenang akan melahirkan keputusan yang jernih.`,
  ].join('\n');

  if (!apiKey) return fallback;

  const prompt = [
    'Kamu adalah mentor eksekutif pribadi Mas Fuqohak (akademisi, pendakwah, penulis) yang hangat, cerdas, tajam, dan benar-benar memotivasi — bukan robot dan bukan ramalan zodiak.',
    `Waktu sekarang: pukul ${jam} WIB, tanggal ${snap.tanggal}, fokus: ${fokus}.`,
    'Data live hari ini:',
    `- Rutinitas HADIR: ${snap.hadir}/${snap.total}`,
    `- Mood: ${snap.moodScore} (${snap.moodStatus})`,
    `- Minum air: ${snap.minum}/10 gelas`,
    `- Wiridan: ${snap.wiridTotal} kali`,
    `- Kalori masuk: ${snap.kaloriMasuk || 0} kcal | Keluar: ${snap.kaloriKeluar || 0} kcal`,
    `- Pemakaian HP hari ini: ${snap.hpMinutes} menit (batas ideal 120 menit)`,
    `- Tugas tertunda (${snap.tugasCount}): ${topTugas}`,
    `- Jadwal ceramah (${snap.ceramahCount}): ${topCeramah}`,
    `- Agenda kampus (${snap.kampusCount}): ${topKampus}`,
    'Tulis dalam Bahasa Indonesia alami dengan 6 poin singkat & berkelas (masing-masing 1 kalimat tajam, total maksimal ~130 kata):',
    '1. 📊 Evaluasi: nilai keseluruhan kegiatan hari ini secara jujur & menyemangati',
    '2. 🎯 Fokus Hari Ini: langkah konkret paling mendesak sekarang',
    '3. 💰 Keuangan: arahan cerdas pengelolaan rezeki, pengeluaran, atau investasi diri',
    '4. 💼 Pekerjaan & Karya: strategi untuk tugas, kampus, menulis, atau ceramah',
    '5. ❤️ Asmara & Relasi: nasehat hangat menjaga keharmonisan, komunikasi & cinta',
    '6. 🕌 Spiritual: pengingat hati, ibadah, dan ketenangan batin',
  ].join('\n');

  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.9, maxOutputTokens: 480 },
        }),
      }
    );
    const json = await resp.json();
    const out = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (out && typeof out === 'string') return out.trim();
  } catch {}
  return fallback;
}

export async function tgCall(token, method, payload = {}) {
  if (!token) return { ok: false, description: 'Token bot belum diatur' };
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await resp.json();
  } catch (err) {
    return { ok: false, description: String(err && err.message ? err.message : err) };
  }
}

export async function sendMsg(token, text, opts = {}) {
  const chatId = opts.chatId || getEnv('TELEGRAM_CHAT_ID');
  if (!token || !chatId) return { ok: false, description: 'Token atau TELEGRAM_CHAT_ID kosong' };
  const body = {
    chat_id: chatId,
    text: String(text || ''),
    parse_mode: opts.parseMode || 'Markdown',
  };
  if (opts.replyMarkup) body.reply_markup = opts.replyMarkup;
  const res = await tgCall(token, 'sendMessage', body);
  // Fallback otomatis ke teks polos jika Telegram menolak format Markdown (mis. karakter "_")
  if (!res?.ok && /parse entities|entity|markdown/i.test(String(res?.description || ''))) {
    const plainBody = { chat_id: chatId, text: String(text || '').replace(/[*_`]/g, '') };
    if (opts.replyMarkup) plainBody.reply_markup = opts.replyMarkup;
    return tgCall(token, 'sendMessage', plainBody);
  }
  return res;
}

export async function removeButtonFromMessage(token, chatId, messageId, existingMarkup, clickedData) {
  if (!existingMarkup || !Array.isArray(existingMarkup.inline_keyboard)) return;
  const remaining = existingMarkup.inline_keyboard.filter(
    (row) => row?.[0]?.callback_data !== clickedData
  );
  if (remaining.length === 0) {
    await tgCall(token, 'editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: '🎉 *SEMUA SUDAH TERCENTANG!*',
      parse_mode: 'Markdown',
    });
  } else {
    await tgCall(token, 'editMessageReplyMarkup', {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: { inline_keyboard: remaining },
    });
  }
}

export async function answerCallback(token, callbackQueryId, text = 'Tercatat!') {
  if (!token || !callbackQueryId) return { ok: false };
  return tgCall(token, 'answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    text,
  });
}

export async function askGeminiCoach(namaKegiatan, status, infoTambahan = '') {
  const apiKey = getEnv('GEMINI_API_KEY');
  const jam = timeWib();
  if (!apiKey) {
    if (status === 'HP_WARN') {
      return `Penggunaan gadget sudah ${infoTambahan}. Letakkan HP sejenak, istirahatkan mata, dan kembali ke prioritas utamamu.`;
    }
    return status === 'HADIR'
      ? `Mantap! Menuntaskan "${namaKegiatan}" pada ${jam} WIB adalah bukti disiplin kuat.`
      : `Ayo segera tuntaskan "${namaKegiatan}" agar ritme hari ini tetap terjaga.`;
  }

  let kondisi = '';
  if (status === 'HP_WARN') {
    kondisi = `Pengguna sudah memakai HP/gadget selama ${infoTambahan} hari ini (pukul ${jam} WIB). Berikan nasehat singkat, tegas tapi penuh kasih agar segera berhenti scrolling dan kembali fokus ke ibadah/karya.`;
  } else if (status === 'HADIR') {
    kondisi = `Pengguna baru menyelesaikan: "${namaKegiatan}" pukul ${jam} WIB. ${infoTambahan}`;
  } else {
    kondisi = `Pengguna menunda/belum mengerjakan: "${namaKegiatan}" pukul ${jam} WIB. ${infoTambahan}`;
  }

  const prompt = `Kamu adalah mentor pribadi yang hangat, ringkas, dan tegas soal disiplin waktu serta spiritualitas Islam. Bahasa Indonesia alami, tanpa salam pembuka, maksimal 2 kalimat.\n\n${kondisi}`;

  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.8, maxOutputTokens: 160 },
        }),
      }
    );
    const json = await resp.json();
    const out = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (out && typeof out === 'string') return out.trim();
  } catch {}

  return status === 'HP_WARN'
    ? `Penggunaan HP sudah ${infoTambahan}. Tarik napas, letakkan gadget, dan alihkan ke aktivitas yang lebih menenangkan.`
    : status === 'HADIR'
      ? `Luar biasa! Disiplin menuntaskan "${namaKegiatan}" tepat waktu.`
      : `Segera tuntaskan "${namaKegiatan}" sekarang agar target harian tetap terjaga.`;
}

export async function askGeminiStrictChase(kind, snap, extraInfo = '') {
  const apiKey = getEnv('GEMINI_API_KEY');
  const jam = timeWib();

  if (kind === 'murojaah') {
    const sisa = getPendingMurojaahRows(snap).length;
    const fallback = `SUDAH JAM ${jam} WIB! Masih tersisa ${sisa || 'beberapa'} slot murojaah yang BELUM dikerjakan — target 7 juz bukan hiasan! Berhenti menunda, ambil mushaf atau buka mode rekam SEKARANG juga!`;
    if (!apiKey) return fallback;
    const prompt = [
      'Kamu adalah guru tahfiz yang SANGAT TEGAS, blak-blakan, keras kepala, dan tidak mau menerima alasan.',
      `Sekarang pukul ${jam} WIB. Mas Fuqohak belum menyelesaikan target murojaah harian 7 juz (masih tersisa ${sisa || 'beberapa'} slot di jadwal RUTINITAS).`,
      extraInfo ? `Konteks: ${extraInfo}` : '',
      'Tulis teguran KERAS, menusuk hati, singkat, dan memerintah agar ia merasa terpaksa dan SEGERA murojaah detik ini juga. Maksimal 2-3 kalimat, Bahasa Indonesia tegas, tanpa salam lembut, tanpa kata kasar/umpatan/merendahkan agama.',
    ].filter(Boolean).join('\n');
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.9, maxOutputTokens: 180 },
          }),
        }
      );
      const json = await resp.json();
      const out = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (out && typeof out === 'string') return out.trim();
    } catch {}
    return fallback;
  }

  // kind === 'fitness'
  const kalMasuk = Number(snap.kaloriMasuk || 0);
  const kalKeluar = Number(snap.kaloriKeluar || 0);
  const fallbackFit = `JAM ${jam} WIB DAN KAMU BELUM FITNESS! Kalori masuk sudah ${kalMasuk} kkal sementara terbakar baru ${kalKeluar} kkal — ingat riwayat asam urat & kolesterolmu! Jangan cuma duduk pegang HP, ganti baju dan bergerak SEKARANG!`;
  if (!apiKey) return fallbackFit;
  const promptFit = [
    'Kamu adalah pelatih fitness pribadi yang SANGAT TEGAS, blak-blakan, dan tidak kompromi dengan rasa malas.',
    `Sekarang pukul ${jam} WIB. Mas Fuqohak BELUM klik selesai FITNESS hari ini. Ia punya riwayat ASAM URAT & KOLESTEROL tinggi.`,
    `Kalori masuk tercatat: ${kalMasuk} kkal. Kalori terbakar: ${kalKeluar} kkal. Pemakaian HP hari ini: ${snap.hpMinutes || 0} menit.`,
    'Tulis peringatan tegas, menohok, singkat (maksimal 2-3 kalimat) dalam Bahasa Indonesia agar ia sadar bahaya menunda olahraga dan LANGSUNG beranjak fitness sekarang.',
  ].join('\n');
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptFit }] }],
          generationConfig: { temperature: 0.9, maxOutputTokens: 180 },
        }),
      }
    );
    const json = await resp.json();
    const out = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (out && typeof out === 'string') return out.trim();
  } catch {}
  return fallbackFit;
}

export function makeProgressBar(current, target, width = 10) {
  const safeTarget = Math.max(1, Number(target) || 1);
  const ratio = Math.max(0, Math.min(1, (Number(current) || 0) / safeTarget));
  const filled = Math.round(ratio * width);
  return '▓'.repeat(filled) + '░'.repeat(Math.max(0, width - filled));
}

function pctLabel(current, target) {
  const safeTarget = Math.max(1, Number(target) || 1);
  return `${Math.round(Math.max(0, Math.min(1, (Number(current) || 0) / safeTarget)) * 100)}%`.padStart(4, ' ');
}

function buildCompactTaskLines(snap) {
  const lines = [];
  for (const t of (snap.tugas || []).slice(0, 3)) {
    const dl = t.deadline ? `  \`${escapeMd(t.deadline)}\`` : '';
    lines.push(`▸ ${escapeMd(String(t.tugas || '').slice(0, 46))}${dl}`);
  }
  for (const c of (snap.ceramah || []).slice(0, 1)) {
    const when = [c.tanggal, c.jam].filter(Boolean).join(' ');
    lines.push(`🎤 ${escapeMd(String(c.tema || 'Ceramah').slice(0, 40))}${when ? ` _(${escapeMd(when)})_` : ''}`);
  }
  for (const k of (snap.kampus || []).slice(0, 1)) {
    const when = [k.tanggal, k.jam].filter(Boolean).join(' ');
    lines.push(`🎓 ${escapeMd(String(k.kegiatan || 'Kampus').slice(0, 40))}${when ? ` _(${escapeMd(when)})_` : ''}`);
  }
  return lines;
}

/**
 * Kartu visual gabungan AIR MINUM + TUGAS HARI INI (berulang tiap 30-60 menit).
 * Rapi, ada progress bar, tombol centang air & tombol selesai tugas langsung dalam 1 kartu!
 */
export async function buildHydrationAndTaskCard(snap, opts = {}) {
  const ramActive = Boolean(opts.ramActive);
  const curMinum = Number(snap.minum || 0);
  const expectedCount = Math.max(curMinum, Number(opts.expectedCount || 10));
  const behind = Math.max(0, expectedCount - curMinum);
  const totalOpenTasks = (snap.tugasCount || 0) + (snap.ceramahCount || 0) + (snap.kampusCount || 0);
  const div = '━━━━━━━━━━━━━━━━━━';

  let header = `💧 *CHECK-IN MISI & AIR*  •  ${timeWib()} WIB`;
  if (curMinum >= 10) header = `🎯 *PENGINGAT TUGAS*  •  ${timeWib()} WIB`;
  else if (behind >= 3) header = `🔥 *ALARM HIDRASI & TUGAS!*  •  ${timeWib()} WIB`;
  else if (ramActive) header = `🌙 *HIDRASI RAMADAN & MISI*  •  ${timeWib()} WIB`;

  const modeNote = ramActive
    ? '_Mode Ramadan (18:10–04:10 WIB)_'
    : (curMinum < 10 && opts.eveningCatchup ? '_Kejar target malam bertahap s/d 21:00_' : '');

  const lines = [header, div];
  lines.push(`\`Air    ${makeProgressBar(curMinum, 10, 10)}  ${curMinum}/10\`${behind > 0 && curMinum < 10 ? ` _(-${behind})_` : (curMinum >= 10 ? ' ✅' : '')}`);
  lines.push(`\`Rutin  ${makeProgressBar(snap.hadir, snap.total, 10)}  ${snap.hadir}/${snap.total}\``);
  if (modeNote) lines.push(modeNote);

  const taskLines = buildCompactTaskLines(snap);
  lines.push('');
  if (taskLines.length > 0) {
    lines.push(`📌 *MISI BELUM TUNTAS (${totalOpenTasks}):*`);
    lines.push(...taskLines);
  } else {
    lines.push('✨ *Daftar tugas, ceramah & kampus bersih!*');
  }

  // Punchline AI singkat (1 kalimat greget, bukan ceramah panjang!)
  let punchline = '';
  if (curMinum < 10 && taskLines.length > 0) {
    punchline = `Minum segelas sekarang, lalu tuntaskan satu baris tugas di atas tanpa menawar.`;
  } else if (curMinum < 10) {
    punchline = `Tubuh yang kurang air gampang lelah dan asam urat naik — isi gelasmu sekarang.`;
  } else {
    punchline = `Air sudah tuntas! Sekarang salurkan fokusmu untuk menumbangkan tugas tertunda.`;
  }

  const apiKey = getEnv('GEMINI_API_KEY');
  if (apiKey && (curMinum < 10 || taskLines.length > 0)) {
    const topT = (snap.tugas || []).slice(0, 2).map((t) => t.tugas).join('; ');
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [{
                text: `Tulis SATU kalimat punchline yang tajam, keren, hangat, dan "greget" (maks 18 kata, Bahasa Indonesia, tanpa tanda kutip, tanpa emoji berlebihan) untuk menyemangati Mas Fuqohak pukul ${timeWib()} WIB. Kondisi: air ${curMinum}/10 gelas${topT ? `, tugas menunggu: ${topT}` : ''}.`,
              }],
            }],
            generationConfig: { temperature: 0.95, maxOutputTokens: 70 },
          }),
        }
      );
      const json = await resp.json();
      const out = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (out && typeof out === 'string') punchline = out.trim().replace(/^["“”]+|["“”]+$/g, '');
    } catch {}
  }

  lines.push(div);
  lines.push(`💬 _“${escapeMd(punchline)}”_`);

  const inline_keyboard = [];
  if (curMinum < 10) {
    inline_keyboard.push([
      { text: '🚰 +1 Gelas', callback_data: 'DONE_MINUM' },
      { text: '🚰 +2 Gelas', callback_data: 'DONE_MINUM_2' },
    ]);
  }
  for (const t of (snap.tugas || []).slice(0, 3)) {
    inline_keyboard.push([{
      text: `✅ Tuntas: ${String(t.tugas || '').slice(0, 28)}`,
      callback_data: `TUGAS_DONE_${t.row}`,
    }]);
  }
  inline_keyboard.push([{ text: '📋 Buka Daftar Rutinitas', callback_data: 'OPEN_MENU' }]);

  return { text: lines.join('\n'), replyMarkup: { inline_keyboard } };
}

/**
 * Kartu Radar Eksekutif Per Jam (07:00–21:00 WIB) — rapi, visual, & nendang.
 */
export async function buildExecutiveRadarCard(snap, fitnessDoneToday = false) {
  const jam = timeWib();
  const sisaMur = getPendingMurojaahRows(snap).length;
  const kurangAir = Math.max(0, 10 - (snap.minum || 0));
  const wiridDone = Boolean(snap.zikirDone) || (snap.wiridIstighfar || 0) >= 1000 || (snap.wiridSholawat || 0) >= 1000;
  const div = '━━━━━━━━━━━━━━━━━━';

  const aiQuote = await generateHourlyShortageAI(snap, fitnessDoneToday);
  const gaps = [];
  if (!fitnessDoneToday) gaps.push('🏋️ Fitness *belum klik*');
  if (sisaMur > 0) gaps.push(`📖 Murojaah *sisa ${sisaMur} slot*`);
  if (kurangAir > 0) gaps.push(`💧 Air *kurang ${kurangAir} gelas*`);
  if (!wiridDone) gaps.push(`📿 Wirid *belum 1.000*`);
  if ((snap.hpMinutes || 0) >= 90) gaps.push(`📱 HP *${snap.hpMinutes} mnt!*`);
  if ((snap.tugasCount || 0) > 0) gaps.push(`📝 Tugas *${snap.tugasCount}*`);
  if ((snap.ceramahCount || 0) > 0) gaps.push(`🎤 Ceramah *${snap.ceramahCount}*`);
  if ((snap.kampusCount || 0) > 0) gaps.push(`🎓 Kampus *${snap.kampusCount}*`);

  const lines = [
    `⚡ *RADAR EKSEKUTIF*  •  ${jam} WIB`,
    div,
    `\`Rutinitas  ${makeProgressBar(snap.hadir, snap.total, 8)} ${pctLabel(snap.hadir, snap.total)} (${snap.hadir}/${snap.total})\``,
    `\`Air Minum  ${makeProgressBar(snap.minum || 0, 10, 8)} ${pctLabel(snap.minum || 0, 10)} (${snap.minum || 0}/10)\``,
    `\`Wiridan    ${makeProgressBar(snap.wiridTotal || 0, 1000, 8)} ${pctLabel(snap.wiridTotal || 0, 1000)}\``,
    `\`Layar HP   ${makeProgressBar(snap.hpMinutes || 0, 120, 8)} ${snap.hpMinutes || 0}m/120m\``,
    div,
  ];

  if (gaps.length > 0) {
    lines.push(`🚨 *PR MENDESAK:*`);
    // Kelompokkan 2 item per baris agar ringkas & artistik
    for (let i = 0; i < gaps.length; i += 2) {
      lines.push(gaps.slice(i, i + 2).join('   •   '));
    }
  } else {
    lines.push(`🏆 *SEMUA TARGET UTAMA HARI INI TUNTAS!*`);
  }

  const taskLines = buildCompactTaskLines(snap);
  if (taskLines.length > 0) {
    lines.push('');
    lines.push(`🎯 *FOKUS TERDEKAT:*`);
    lines.push(...taskLines.slice(0, 3));
  }

  lines.push(div);
  lines.push(`🧠 _“${escapeMd(aiQuote)}”_`);

  const inline_keyboard = [];
  if (kurangAir > 0) {
    inline_keyboard.push([
      { text: '🚰 +1 Gelas', callback_data: 'DONE_MINUM' },
      { text: '🚰 +2 Gelas', callback_data: 'DONE_MINUM_2' },
    ]);
  }
  if ((snap.tugas || []).length > 0) {
    const firstT = snap.tugas[0];
    inline_keyboard.push([{ text: `✅ Tuntas: ${String(firstT.tugas || '').slice(0, 28)}`, callback_data: `TUGAS_DONE_${firstT.row}` }]);
  }
  inline_keyboard.push([{ text: '📋 Centang Rutinitas', callback_data: 'OPEN_MENU' }]);

  return { text: lines.join('\n'), replyMarkup: { inline_keyboard } };
}

export async function generateHourlyShortageAI(snap, fitnessDoneToday = false) {
  const jam = timeWib();
  const sisaMur = getPendingMurojaahRows(snap).length;
  const kurangAir = Math.max(0, 10 - (snap.minum || 0));
  const wiridDone = Boolean(snap.zikirDone) || (snap.wiridIstighfar || 0) >= 1000 || (snap.wiridSholawat || 0) >= 1000;
  const belumNames = (snap.belum || []).slice(0, 4).map((b) => b.kegiatan).join(', ');

  const shortages = [];
  if (kurangAir > 0) shortages.push(`minum kurang ${kurangAir} gelas`);
  if (!fitnessDoneToday) shortages.push('belum fitness');
  if (sisaMur > 0) shortages.push(`${sisaMur} slot murojaah tersisa`);
  if (!wiridDone) shortages.push(`wiridan belum 1.000`);
  if ((snap.hpMinutes || 0) >= 90) shortages.push(`HP ${snap.hpMinutes} mnt`);
  if ((snap.tugasCount || 0) > 0) shortages.push(`${snap.tugasCount} tugas tertunda`);
  if ((snap.ceramahCount || 0) > 0) shortages.push(`${snap.ceramahCount} ceramah`);
  if ((snap.kampusCount || 0) > 0) shortages.push(`${snap.kampusCount} agenda kampus`);

  if (shortages.length === 0) {
    return `Pukul ${jam} WIB — ritme hari ini bersih tanpa tunggakan. Jaga kualitas istirahatmu!`;
  }

  const fallback = `Waktu terus jalan: ${shortages.slice(0, 3).join(', ')} masih menunggu. Pilih satu yang paling cepat diselesaikan dalam 10 menit sekarang!`;
  const apiKey = getEnv('GEMINI_API_KEY');
  if (!apiKey) return fallback;

  const prompt = [
    'Kamu adalah mentor pribadi kelas atas yang kharismatik, tajam, singkat, dan bergaya bahasa hidup (BUKAN laporan robot).',
    `Sekarang pukul ${jam} WIB. Kekurangan yang belum tuntas: ${shortages.join(', ')}.`,
    belumNames ? `Slot rutinitas pending: ${belumNames}.` : '',
    'Tulis HANYA 1–2 kalimat punchline tajam (maks 28 kata, tanpa salam, tanpa bullet, tanpa tanda kutip) yang membuat Mas Fuqohak langsung tergerak bertindak detik ini.',
  ].filter(Boolean).join('\n');

  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.92, maxOutputTokens: 110 },
        }),
      }
    );
    const json = await resp.json();
    const out = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (out && typeof out === 'string') return out.trim().replace(/^["“”]+|["“”]+$/g, '');
  } catch {}
  return fallback;
}

function addDaysWibIso(daysToAdd) {
  const base = new Date(Date.now() + daysToAdd * 86400000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(base);
}

function resolveWeekdayIso(dayWord) {
  const map = { minggu: 0, ahad: 0, senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, "jum'at": 5, sabtu: 6 };
  const target = map[dayWord.toLowerCase()];
  if (target === undefined) return '';
  const todayStr = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', weekday: 'short' }).format(new Date());
  const curMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const cur = curMap[todayStr] ?? 0;
  let diff = (target - cur + 7) % 7;
  if (diff === 0) diff = 7;
  return addDaysWibIso(diff);
}

/**
 * Parse pesan agenda multi-baris dari Telegram menjadi item siap tulis ke Google Sheet:
 * - Mengandung kata ceramah/dakwah/pengajian/khutbah/kajian/majelis/masjid -> target 'ceramah'
 * - Mengandung kata kampus/kuliah/mengajar/rapat/prodi/dosen/mahasiswa/kerja/jurnal/skripsi/uin -> target 'kampus'
 * - Tanpa tanggal / umum -> target 'tugas'
 */
export function parseAgendaLines(rawText, defaultTomorrowIfDated = false, forcedDefaultTarget = null) {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) return [];

  // Buang awalan perintah di awal pesan
  const stripped = cleaned.replace(/^(agenda|besok|\/besok|\/tambah_tugas|\/tambah_kampus|\/tambah_ceramah)\s*[:\-]?\s*/i, '');
  const lines = stripped
    .split(/\r?\n|;/)
    .map((ln) => ln.replace(/^[-•*\d.)]+\s*/, '').trim())
    .filter((ln) => ln.length >= 2);

  const curYear = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric' }).format(new Date());
  const items = [];

  for (const origLine of lines) {
    let line = origLine;
    let forcedTarget = null;
    const prefixMatch = line.match(/^(ceramah|dakwah|kajian|kampus|kerja|kerjaan|kuliah|tugas|todo)\s*[:\-]\s*(.+)$/i);
    if (prefixMatch) {
      const p = prefixMatch[1].toLowerCase();
      if (/ceramah|dakwah|kajian/.test(p)) forcedTarget = 'ceramah';
      else if (/kampus|kerja|kuliah/.test(p)) forcedTarget = 'kampus';
      else forcedTarget = 'tugas';
      line = prefixMatch[2].trim();
    }

    // Ekstrak tanggal bila disebutkan
    let tanggal = '';
    const isoMatch = line.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    const dmyMatch = line.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
    const dayMatch = line.match(/\b(besok|lusa|hari ini|senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|ahad)\b/i);

    if (isoMatch) {
      tanggal = isoMatch[1];
    } else if (dmyMatch) {
      const dd = String(dmyMatch[1]).padStart(2, '0');
      const mm = String(dmyMatch[2]).padStart(2, '0');
      let yy = dmyMatch[3] ? String(dmyMatch[3]) : curYear;
      if (yy.length === 2) yy = `20${yy}`;
      tanggal = `${yy}-${mm}-${dd}`;
    } else if (dayMatch) {
      const w = dayMatch[1].toLowerCase();
      if (w === 'besok') tanggal = addDaysWibIso(1);
      else if (w === 'lusa') tanggal = addDaysWibIso(2);
      else if (w === 'hari ini') tanggal = addDaysWibIso(0);
      else tanggal = resolveWeekdayIso(w);
    }

    // Ekstrak jam bila ada (format 19:30, 08.00, jam 9, ba'da isya/maghrib/subuh)
    let jam = '';
    const jamMatch = line.match(/(?:jam|pukul|pkl)?\s*\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/i);
    const badaMatch = line.match(/\b(ba'?da\s+(?:subuh|dzuhur|ashar|maghrib|isya))\b/i);
    if (jamMatch) {
      jam = `${String(jamMatch[1]).padStart(2, '0')}:${jamMatch[2]}`;
    } else if (badaMatch) {
      jam = badaMatch[1];
    }

    // Ekstrak tempat bila memakai pemisah "| lokasi" atau "di <tempat>"
    let tempat = '';
    const partsPipe = line.split('|').map((p) => p.trim()).filter(Boolean);
    if (partsPipe.length >= 2) {
      tempat = partsPipe[partsPipe.length - 1];
      line = partsPipe.slice(0, -1).join(' ');
    } else {
      const diMatch = line.match(/\s+di\s+([^,;]+)$/i);
      if (diMatch) {
        tempat = diMatch[1].trim();
        line = line.slice(0, diMatch.index).trim();
      }
    }

    // Ekstrak nomor HP/WA opsional untuk jadwal ceramah (bisa ditulis sebelum atau sesudah "|")
    let noHp = '';
    const phoneMatch = origLine.match(/(?:\+?62|0)8\d{7,12}\b/);
    if (phoneMatch) {
      noHp = phoneMatch[0];
      tempat = tempat.replace(noHp, '').replace(/\s+/g, ' ').replace(/[-–,;:\s]+$/, '').trim();
    }

    // Tentukan target tab sheet (prioritaskan awalan baris, lalu target tombol yang dipilih, lalu deteksi kata kunci)
    const low = origLine.toLowerCase();
    let target = forcedTarget || forcedDefaultTarget;
    if (!target) {
      if (/(ceramah|dakwah|pengajian|khutbah|kajian|majelis|tabligh|maulid|masjid|mushola|tausiah|tausiyah)/.test(low)) {
        target = 'ceramah';
      } else if (/(kampus|kuliah|mengajar|ngajar|rapat|prodi|dosen|mahasiswa|skripsi|tesis|jurnal|penelitian|artikel|administrasi|kerja|kerjaan|kantor|uin|fakultas|seminar|sidang|bimbingan)/.test(low)) {
        target = 'kampus';
      } else {
        target = 'tugas';
      }
    }

    // Jika masuk CERAMAH/KAMPUS tanpa tanggal eksplisit saat membalas prompt 20:00, otomatis isi tanggal besok
    if (!tanggal && defaultTomorrowIfDated && (target === 'ceramah' || target === 'kampus')) {
      tanggal = addDaysWibIso(1);
    }

    // Rapikan judul agar bersih dari token tanggal/jam/noHp yang sudah dipisah
    const titleClean = line
      .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '')
      .replace(/\b\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?\b/g, '')
      .replace(/(?:jam|pukul|pkl)?\s*\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/gi, '')
      .replace(/(?:\+?62|0)8\d{7,12}\b/g, '')
      .replace(/\b(besok|lusa|hari ini)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim() || origLine;

    const item = { target, title: titleClean.slice(0, 160), tanggal, jam, tempat: tempat.slice(0, 100) };
    if (noHp && target === 'ceramah') item.noHp = noHp;
    items.push(item);
  }
  return items;
}


