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

const MAX_BASE64_LENGTH = 600000; // ~450 KB binary (klip pendek 2–4 detik)
const PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemini-helium';
const UPSTREAM_TIMEOUT_MS = 18000;

let cachedAiClient = null;
let cachedApiKey = null;

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: UPSTREAM_TIMEOUT_MS,
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedAiClient;
}

const SYSTEM_INSTRUCTION = [
  'Pendeteksi perintah jeda perekam murojaah Indonesia (sering bermasker & TWS Bluetooth di tempat bising).',
  'Kembalikan command="pause" HANYA jika pengguna jelas mengucapkan: "jos jis" (atau josjis/joss jiss/jos gis), "berhenti" (atau berenti/brenti), "jeda rekaman", "stop rekaman", atau "pause rekaman".',
  'Kembalikan command="none" untuk SEMUA bacaan Al-Qur\'an berbahasa Arab, dzikir, doa, napas, batuk, suara jalan/angin, atau kata yang tidak jelas.',
  'Jika ragu, wajib command="none".',
  'Isi "heard" dengan transkrip singkat maksimal 5 kata dari suara apa pun yang terdengar (meski lirih/terputus), kosongkan hanya jika benar-benar hening.',
].join(' ');

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    command: {
      type: 'string',
      enum: ['pause', 'none'],
    },
    heard: {
      type: 'string',
    },
  },
  required: ['command', 'heard'],
};

async function runCommandCheck(ai, model, mimeType, audioBase64) {
  const callPromise = ai.interactions.create({
    model,
    input: [
      {
        type: 'audio',
        mime_type: mimeType,
        data: audioBase64,
      },
      {
        type: 'text',
        text: 'Deteksi perintah jeda. Kembalikan JSON.',
      },
    ],
    system_instruction: SYSTEM_INSTRUCTION,
    generation_config: {
      thinking_level: 'minimal',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: RESPONSE_SCHEMA,
    },
    store: false,
  });

  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error('Upstream Gemini timeout');
      err.code = 'UPSTREAM_TIMEOUT';
      reject(err);
    }, UPSTREAM_TIMEOUT_MS);
  });

  try {
    return await Promise.race([callPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
    callPromise.catch(() => {});
  }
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
  const ai = getGeminiClient();
  if (!ai) {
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

  let usedModel = PRIMARY_MODEL;
  try {
    let interaction;
    try {
      interaction = await runCommandCheck(ai, PRIMARY_MODEL, mimeType, audioBase64);
    } catch (firstErr) {
      const firstStatus = typeof firstErr?.status === 'number' ? firstErr.status : 0;
      const firstMsg = String(firstErr?.message || '');
      // Jika model lite belum tersedia/404, coba sekali dengan gemini-helium
      if (firstStatus === 404 || /NOT_FOUND|not found|unsupported/i.test(firstMsg)) {
        usedModel = FALLBACK_MODEL;
        interaction = await runCommandCheck(ai, FALLBACK_MODEL, mimeType, audioBase64);
      } else {
        throw firstErr;
      }
    }

    const rawText = (interaction.output_text || '').trim();
    let parsed = { command: 'none', heard: '' };
    if (rawText) {
      try {
        const obj = JSON.parse(rawText);
        if (obj && typeof obj === 'object') {
          parsed = {
            command: obj.command === 'pause' ? 'pause' : 'none',
            heard: typeof obj.heard === 'string' ? obj.heard.trim().slice(0, 80) : '',
          };
        }
      } catch {
        parsed = { command: 'none', heard: rawText.slice(0, 60) };
      }
    }

    return res.status(200).json({
      success: true,
      command: parsed.command,
      heard: parsed.heard,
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
