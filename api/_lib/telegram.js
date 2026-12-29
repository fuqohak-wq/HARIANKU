import crypto from 'crypto';

const DEFAULT_ROUTINE_ITEMS = [
  { id: 'subuh', jam: '04:30', nama: 'Shalat Subuh & Dzikir Pagi' },
  { id: 'murojaah', jam: '05:15', nama: 'Murojaah Al-Qur\'an' },
  { id: 'olahraga', jam: '16:00', nama: 'Olahraga / Gym / Fitness' },
  { id: 'membaca', jam: '19:30', nama: 'Membaca Kitab / Tafsir' },
  { id: 'zikir', jam: '20:30', nama: 'Zikir / Sholawat (1000x)' },
  { id: 'sedekah', jam: '12:00', nama: 'Sedekah Harian' },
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

export async function getDailyState(dateKey = todayWib()) {
  const fallback = {
    tanggal: dateKey,
    done: {},
    minum: 0,
    zikir: 0,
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
    return { ...fallback, ...parsed, done: parsed.done || {}, murojaahLog: Array.isArray(parsed.murojaahLog) ? parsed.murojaahLog : [] };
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

export function getRoutineItems() {
  return DEFAULT_ROUTINE_ITEMS;
}

export function isRedisConfigured() {
  return hasRedis();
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
  return tgCall(token, 'sendMessage', body);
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
    return status === 'HADIR'
      ? `Mantap! Menuntaskan "${namaKegiatan}" pada ${jam} WIB adalah bukti disiplin kuat.`
      : `Ayo segera tuntaskan "${namaKegiatan}" agar ritme hari ini tetap terjaga.`;
  }

  const prompt =
    `Kamu adalah mentor pribadi yang hangat, ringkas, dan tegas soal disiplin waktu serta spiritualitas Islam. Bahasa Indonesia alami, tanpa salam pembuka, maksimal 2 kalimat.\n\n` +
    (status === 'HADIR'
      ? `Pengguna baru menyelesaikan: "${namaKegiatan}" pukul ${jam} WIB. ${infoTambahan}`
      : `Pengguna menunda/belum mengerjakan: "${namaKegiatan}" pukul ${jam} WIB. ${infoTambahan}`);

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

  return status === 'HADIR'
    ? `Luar biasa! Disiplin menuntaskan "${namaKegiatan}" tepat waktu.`
    : `Segera tuntaskan "${namaKegiatan}" sekarang agar target harian tetap terjaga.`;
}

export function buildMenuKeyboard(state) {
  const rows = [];
  for (const item of DEFAULT_ROUTINE_ITEMS) {
    if (!state.done[item.id]) {
      rows.push([{ text: `✅ ${item.jam} • ${item.nama}`, callback_data: `DONE_${item.id.toUpperCase()}` }]);
    }
  }
  if ((state.minum || 0) < 10) {
    rows.push([{ text: `🚰 +1 Minum (${state.minum || 0}/10 gelas)`, callback_data: 'DONE_MINUM' }]);
  }
  return rows;
}

export function buildRekapText(state) {
  const items = getRoutineItems();
  let selesai = 0;
  const lines = items.map((it) => {
    const ok = Boolean(state.done[it.id]);
    if (ok) selesai++;
    return `${ok ? '✅' : '⬜'} ${it.jam} — ${escapeMd(it.nama)}`;
  });
  return [
    `📊 *REKAP HARIAN (${state.tanggal})*`,
    `Progres: *${selesai}/${items.length}* kegiatan selesai`,
    `🚰 Minum: *${state.minum || 0}/10* gelas`,
    `📿 Zikir: *${state.zikir || 0}/1000*`,
    '',
    ...lines,
  ].join('\n');
}
