import { GoogleGenAI } from '@google/genai';

export const config = {
  maxDuration: 25,
};

const ALLOWED_MIME_TYPES = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
]);

const MAX_BASE64_LENGTH = 600000; // ~450 KB binary (klip pendek 1–4 detik)
const PRIMARY_MODEL = 'gemini-3.5-transcribe';
const FALLBACK_MODEL = 'gemini-helium';
const UPSTREAM_TIMEOUT_MS = 15000;

let cachedAudioClient = null;
let cachedFallbackClient = null;
let cachedApiKey = null;

function ensureClients() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedAudioClient || !cachedFallbackClient || cachedApiKey !== apiKey) {
    // gemini-3.5-transcribe wajib menggunakan apiVersion: "v1beta" (SDK 3.x default ke v1)
    cachedAudioClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: UPSTREAM_TIMEOUT_MS,
      },
    });
    cachedFallbackClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: UPSTREAM_TIMEOUT_MS,
      },
    });
    cachedApiKey = apiKey;
  }
  return { audioAi: cachedAudioClient, fallbackAi: cachedFallbackClient };
}

function normalizeTranscript(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectPauseCommand(rawTranscript) {
  const norm = normalizeTranscript(rawTranscript);
  if (!norm) return false;

  // 1) "JOS JIS" beserta variasi ejaan transkripsi (masker/TWS)
  if (/\b(jos+|joss|jus+|joes|joz|gos|yos|djos|jhos|zosh?)\s+(jis+|jiss|jes+|jiz|gis|chis|yis)\b/.test(norm)) {
    return true;
  }
  if (/\b(josjis|jossjiss|josgis|jusjis|joesjis|jozjis|josjiss|jossjis|djosjis|yosyis)\b/.test(norm)) {
    return true;
  }

  // 2) "BERHENTI" dan variasi teredam masker/TWS (hindari "berantakan/berantem")
  if (/\b(berh?ent[iy]\w*|brent[iy]\w*|brant[iy]\b|perhent[iy]\b|behent[iy]\b|berhant[iy]\b|barent[iy]\b|berente\b|berhent\b|hentikan\b)\b/.test(norm)) {
    return true;
  }

  // 3) Frasa eksplisit dua kata
  if (/\b(jeda|jedah|stop|setop|pause|tutup)\s+(rekam\w*|muroj\w*|muraj\w*|sekarang|dulu)\b/.test(norm)) {
    return true;
  }

  return false;
}

function detectResumeCommand(rawTranscript) {
  const norm = normalizeTranscript(rawTranscript);
  if (!norm) return false;

  if (/\b(lanjut\w*|lanjud\b|lajut\b|lanju\b|lanjoot\b|nanjut\b|langut\b|layut\b)\b/.test(norm)) {
    return true;
  }
  if (/\b(next|neks|nex|nek)\s+(next|neks|nex|nek)\b/.test(norm)) {
    return true;
  }
  if (/\b(mulai|resume|continue)\s+(rekam\w*|muroj\w*|muraj\w*)\b/.test(norm)) {
    return true;
  }
  return false;
}

function withTimeout(promise, ms) {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error('Upstream Gemini timeout');
      err.code = 'UPSTREAM_TIMEOUT';
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
    promise.catch(() => {});
  });
}

async function transcribeWithPrimary(audioAi, mimeType, audioBase64, mode) {
  const targetWords = mode === 'resume'
    ? 'especially Indonesian resume commands like "lanjut", "lanjutkan", or "next next"'
    : 'especially Indonesian pause commands like "berhenti", "jos jis", or "jeda rekaman"';
  return withTimeout(
    audioAi.interactions.create({
      model: PRIMARY_MODEL,
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: `Transcribe the closest foreground speaker verbatim in Indonesian or Arabic (${targetWords}). The speaker may be wearing a mask or headset with background noise or chatter. Ignore distant background voices if possible. Output only the spoken words, or empty string if silent.`,
        },
      ],
      store: false,
    }),
    UPSTREAM_TIMEOUT_MS
  );
}

async function transcribeWithFallback(fallbackAi, mimeType, audioBase64, mode) {
  const targetWords = mode === 'resume'
    ? 'such as "lanjut" or "lanjutkan"'
    : 'such as "berhenti", "jos jis", or "jeda rekaman"';
  return withTimeout(
    fallbackAi.interactions.create({
      model: FALLBACK_MODEL,
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: `Transcribe only the words actually spoken by the closest foreground speaker (${targetWords}). Ignore faint background noise. If there is no clear speech, output nothing.`,
        },
      ],
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
    }),
    UPSTREAM_TIMEOUT_MS
  );
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Health/warm-up check agar container serverless siap sebelum perintah suara dikirim
  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
      model: PRIMARY_MODEL,
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Gunakan metode POST.' });
  }

  const startedAt = Date.now();
  const clients = ensureClients();
  if (!clients) {
    return res.status(503).json({
      success: false,
      error: 'Kunci server AI (GEMINI_API_KEY) belum dikonfigurasi di server.',
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : null;
  if (!body || typeof body.audioBase64 !== 'string') {
    return res.status(400).json({ success: false, error: 'Data audio tidak valid.' });
  }

  const audioBase64 = body.audioBase64.trim();
  if (!audioBase64 || audioBase64.length > MAX_BASE64_LENGTH) {
    return res.status(400).json({ success: false, error: 'Ukuran klip audio di luar batas.' });
  }
  if (!/^[A-Za-z0-9+/=]+$/.test(audioBase64)) {
    return res.status(400).json({ success: false, error: 'Format base64 audio tidak valid.' });
  }

  const rawMime = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : 'audio/wav';
  const mimeType = ALLOWED_MIME_TYPES.has(rawMime) ? rawMime : 'audio/wav';
  const mode = body.mode === 'resume' ? 'resume' : 'pause';

  let usedModel = PRIMARY_MODEL;
  try {
    let interaction;
    try {
      interaction = await transcribeWithPrimary(clients.audioAi, mimeType, audioBase64, mode);
    } catch (firstErr) {
      const firstStatus = typeof firstErr?.status === 'number' ? firstErr.status : 0;
      const firstMsg = String(firstErr?.message || '');
      if (firstStatus === 404 || /NOT_FOUND|not found|unsupported/i.test(firstMsg)) {
        usedModel = FALLBACK_MODEL;
        interaction = await transcribeWithFallback(clients.fallbackAi, mimeType, audioBase64, mode);
      } else {
        throw firstErr;
      }
    }

    const heardRaw = (interaction?.output_text || '').trim();
    // Bersihkan tanda kutip pembungkus jika model menambahkannya
    const heard = heardRaw.replace(/^["'`]+|["'`]+$/g, '').trim().slice(0, 80);
    const matched = mode === 'resume' ? detectResumeCommand(heard) : detectPauseCommand(heard);

    return res.status(200).json({
      success: true,
      command: matched ? mode : 'none',
      heard,
      model: usedModel,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (err) {
    const elapsedMs = Date.now() - startedAt;
    const status = typeof err?.status === 'number' ? err.status : 502;
    const msg = String(err?.message || 'Gagal menghubungi server AI.');
    console.error('Error /api/cek-perintah:', usedModel, status, elapsedMs + 'ms', msg);

    if (err?.code === 'UPSTREAM_TIMEOUT' || /timeout|aborted/i.test(msg)) {
      return res.status(504).json({
        success: false,
        error: `Koneksi ke Gemini timeout (${(elapsedMs / 1000).toFixed(1)} dtk). Coba tes lagi.`,
        elapsedMs,
      });
    }
    if (status === 403 || /API_KEY_INVALID|PERMISSION_DENIED|UNAUTHENTICATED/i.test(msg) || (status === 400 && /api[_\s]?key/i.test(msg))) {
      return res.status(503).json({
        success: false,
        error: 'Kunci GEMINI_API_KEY di Vercel tidak valid atau tidak punya izin.',
        elapsedMs,
      });
    }
    if (status === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) {
      return res.status(429).json({
        success: false,
        error: 'Kuota API Gemini sedang penuh, tunggu beberapa detik.',
        elapsedMs,
      });
    }
    return res.status(502).json({
      success: false,
      error: `Server AI error (HTTP ${status}). Coba ulang sebentar lagi.`,
      elapsedMs,
    });
  }
}
