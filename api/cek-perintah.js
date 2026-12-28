import { GoogleGenAI } from '@google/genai';

const ALLOWED_MIME_TYPES = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
]);

const MAX_BASE64_LENGTH = 600000; // ~450 KB binary (klip pendek 2–4 detik)

let cachedAiClient = null;
let cachedApiKey = null;

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedAiClient;
}

const SYSTEM_INSTRUCTION = [
  'Kamu adalah pendeteksi perintah suara JEDA untuk aplikasi perekam murojaah Al-Qur\'an berbahasa Indonesia.',
  'Pengguna sering memakai masker dan headset Bluetooth TWS di tempat bising (mobil/sepeda).',
  'Tugasmu: dengarkan klip audio pendek lalu tentukan apakah pengguna SENGAJA mengucapkan perintah jeda.',
  'Kembalikan command="pause" HANYA jika pengguna jelas mengucapkan salah satu perintah ini:',
  '- "jos jis" (atau pelafalan dekat: "josjis", "joss jiss", "jos gis", "jos jiz")',
  '- "berhenti" (atau "berenti", "brenti")',
  '- "jeda rekaman" atau "stop rekaman" atau "pause rekaman"',
  'ATURAN KETAT ANTI-SALAH-JEDA:',
  '- Kembalikan command="none" untuk SEMUA bacaan Al-Qur\'an berbahasa Arab, doa, dzikir, napas, batuk, suara angin/kendaraan, gumaman, atau kata yang tidak jelas.',
  '- Jangan pernah menebak "pause" jika ragu. Jika ragu, wajib kembalikan command="none".',
  '- Pada field "heard", tulis transkrip sangat singkat (maksimal 6 kata) dari apa yang benar-benar terdengar, atau string kosong jika hening/noise.',
].join('\n');

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    command: {
      type: 'string',
      enum: ['pause', 'none'],
      description: 'pause hanya jika perintah jeda eksplisit terdengar jelas; selain itu none.',
    },
    heard: {
      type: 'string',
      description: 'Transkrip singkat dari suara yang terdengar.',
    },
  },
  required: ['command', 'heard'],
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Gunakan metode POST.' });
  }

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

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        {
          type: 'audio',
          mime_type: mimeType,
          data: audioBase64,
        },
        {
          type: 'text',
          text: 'Dengarkan klip audio pendek ini. Kembalikan JSON sesuai skema.',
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
    });
  } catch (err) {
    const status = typeof err?.status === 'number' ? err.status : 502;
    const msg = String(err?.message || 'Gagal menghubungi server AI.');
    console.error('Error /api/cek-perintah:', status, msg);

    if (status === 400 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
      return res.status(503).json({
        success: false,
        error: 'Kunci AI server perlu diperiksa di pengaturan Secrets.',
      });
    }
    if (status === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) {
      return res.status(429).json({
        success: false,
        error: 'Kuota server AI sedang penuh, tunggu sebentar.',
      });
    }
    return res.status(502).json({
      success: false,
      error: 'Server AI sedang sibuk, coba ulang beberapa detik lagi.',
    });
  }
}
