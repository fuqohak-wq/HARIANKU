function getEnv(name) {
  return String(process.env[name] || '').trim();
}

export function getBridgeUrl() {
  return getEnv('SHEETS_BRIDGE_URL');
}

export function getBridgeSecret() {
  return getEnv('SHEETS_BRIDGE_SECRET');
}

export function isSheetBridgeConfigured() {
  return Boolean(getBridgeUrl());
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal, redirect: 'follow' });
  } finally {
    clearTimeout(id);
  }
}

function validateBridgeUrl(baseUrl) {
  if (!baseUrl) return 'SHEETS_BRIDGE_URL belum diatur di Vercel.';
  if (!/^https:\/\//i.test(baseUrl)) return 'SHEETS_BRIDGE_URL harus diawali https://';
  if (/script\.google\.com/i.test(baseUrl) && !/\/exec(\?|$)/i.test(baseUrl)) {
    return 'SHEETS_BRIDGE_URL harus URL Web App berakhiran /exec (bukan /edit atau /dev).';
  }
  return '';
}

async function parseBridgeJson(resp) {
  const text = await resp.text();
  if (!text) return { ok: false, error: `Respon kosong (HTTP ${resp.status})` };
  if (/^\s*<(!doctype|html)/i.test(text)) {
    return {
      ok: false,
      error: 'Google Sheet mengembalikan halaman HTML, bukan JSON. Pastikan Deploy Apps Script diset "Who has access: Anyone", URL berakhiran /exec, dan izin sudah disetujui di editor Apps Script.',
    };
  }
  try {
    return JSON.parse(text);
  } catch {
    return { ok: false, error: `Respon tidak valid dari Google Sheet (HTTP ${resp.status}).` };
  }
}

export async function fetchSheetStatus() {
  const baseUrl = getBridgeUrl();
  const urlErr = validateBridgeUrl(baseUrl);
  if (urlErr) return { ok: false, configured: Boolean(baseUrl), error: urlErr };

  const u = new URL(baseUrl);
  u.searchParams.set('action', 'status');
  u.searchParams.set('_t', String(Date.now()));
  const secret = getBridgeSecret();
  if (secret) u.searchParams.set('secret', secret);

  try {
    const resp = await fetchWithTimeout(u.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const data = await parseBridgeJson(resp);
    if (!resp.ok && data.ok !== false) return { ok: false, configured: true, error: `HTTP ${resp.status}` };
    return { ...data, configured: true };
  } catch (err) {
    return { ok: false, configured: true, error: String(err?.message || err) };
  }
}

export async function fetchRoutineChart(limit = 30) {
  const baseUrl = getBridgeUrl();
  const urlErr = validateBridgeUrl(baseUrl);
  if (urlErr) return { ok: false, configured: Boolean(baseUrl), error: urlErr };

  const u = new URL(baseUrl);
  u.searchParams.set('action', 'routine_chart');
  u.searchParams.set('limit', String(limit));
  u.searchParams.set('_t', String(Date.now()));
  const secret = getBridgeSecret();
  if (secret) u.searchParams.set('secret', secret);

  try {
    const resp = await fetchWithTimeout(u.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const data = await parseBridgeJson(resp);
    if (!resp.ok && data.ok !== false) return { ok: false, configured: true, error: `HTTP ${resp.status}` };
    return { ...data, configured: true };
  } catch (err) {
    return { ok: false, configured: true, error: String(err?.message || err) };
  }
}

export async function postSheetAction(action, payload = {}) {
  const baseUrl = getBridgeUrl();
  const urlErr = validateBridgeUrl(baseUrl);
  if (urlErr) return { ok: false, configured: Boolean(baseUrl), error: urlErr };

  const body = { ...payload, action };
  const secret = getBridgeSecret();
  if (secret) body.secret = secret;

  try {
    const resp = await fetchWithTimeout(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await parseBridgeJson(resp);
    if (!resp.ok && data.ok !== false) return { ok: false, configured: true, error: `HTTP ${resp.status}` };
    return { ...data, configured: true };
  } catch (err) {
    return { ok: false, configured: true, error: String(err?.message || err) };
  }
}
