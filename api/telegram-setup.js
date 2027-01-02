import { botCommands, getBotToken, getEnv, mainReplyKeyboard, sendMsg, tgCall, verifyBearerCron } from './_lib/telegram.js';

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
    return res.status(400).json({ ok: false, error: 'APP_URL HTTPS belum valid. Isi URL Vercel Anda (contoh: https://namaprojek.vercel.app).' });
  }

  const webhookSecret = getEnv('TELEGRAM_WEBHOOK_SECRET');
  const bots = ['utama', 'murojaah', 'olahraga'];
  const report = {};
  let configuredCount = 0;
  let failedCount = 0;

  for (const key of bots) {
    const token = getBotToken(key);
    if (!token) {
      report[key] = { ok: false, skipped: 'Token belum diatur di Vercel Environment Variables' };
      continue;
    }
    configuredCount++;
    const me = await tgCall(token, 'getMe');
    if (!me?.ok) {
      failedCount++;
      report[key] = { ok: false, step: 'getMe', error: me?.description || 'Token bot tidak valid' };
      continue;
    }

    const hookUrl = `${baseUrl.replace(/\/+$/, '')}/api/telegram?bot=${key}`;
    const payload = {
      url: hookUrl,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: true,
    };
    if (webhookSecret) payload.secret_token = webhookSecret;

    const setRes = await tgCall(token, 'setWebhook', payload);
    const info = await tgCall(token, 'getWebhookInfo');
    if (!setRes?.ok) failedCount++;

    let menuPinned = null;
    if (key === 'utama') {
      await tgCall(token, 'setMyCommands', { commands: botCommands() });
      await tgCall(token, 'setChatMenuButton', { menu_button: { type: 'commands' } });
      if (getEnv('TELEGRAM_CHAT_ID')) {
        const pinRes = await sendMsg(token, '✅ Menu utama permanen (1 baris) sudah aktif di bawah — siap dipakai kapan saja tanpa menunggu jadwal.', {
          replyMarkup: mainReplyKeyboard(),
        });
        menuPinned = Boolean(pinRes?.ok);
      }
    }

    report[key] = {
      ok: Boolean(setRes?.ok),
      botUsername: me?.result?.username || '',
      webhookUrl: hookUrl,
      setWebhook: setRes?.description || setRes?.ok,
      menuPinned,
      pendingUpdates: info?.result?.pending_update_count ?? null,
      lastError: info?.result?.last_error_message || null,
    };
  }

  const overallOk = configuredCount > 0 && failedCount === 0;
  return res.status(overallOk ? 200 : 500).json({
    ok: overallOk,
    baseUrl,
    configuredCount,
    failedCount,
    hasWebhookSecret: Boolean(webhookSecret),
    report,
  });
}
