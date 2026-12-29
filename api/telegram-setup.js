import { getBotToken, getEnv, tgCall, verifyBearerCron } from './_lib/telegram.js';

export const config = {
  maxDuration: 20,
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Gunakan POST dengan header Authorization: Bearer <CRON_SECRET>' });
  }

  const auth = verifyBearerCron(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }

  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
  const baseUrl = getEnv('APP_URL') || (host ? `https://${host}` : '');
  if (!baseUrl || !/^https:\/\//i.test(baseUrl)) {
    return res.status(400).json({ ok: false, error: 'APP_URL HTTPS belum tersedia.' });
  }

  const webhookSecret = getEnv('TELEGRAM_WEBHOOK_SECRET');
  const bots = ['utama', 'murojaah', 'olahraga'];
  const report = {};

  for (const key of bots) {
    const token = getBotToken(key);
    if (!token) {
      report[key] = { ok: false, skipped: 'Token belum diatur' };
      continue;
    }
    const hookUrl = `${baseUrl.replace(/\/+$/, '')}/api/telegram?bot=${key}`;
    const payload = {
      url: hookUrl,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: true,
    };
    if (webhookSecret) payload.secret_token = webhookSecret;
    report[key] = await tgCall(token, 'setWebhook', payload);
  }

  return res.status(200).json({ ok: true, baseUrl, report });
}
