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

export async function fetchSheetStatus() {
  const baseUrl = getBridgeUrl();
  if (!baseUrl) return { ok: false, configured: false, error: 'SHEETS_BRIDGE_URL belum diatur.' };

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
    if (!resp.ok) return { ok: false, configured: true, error: `HTTP ${resp.status}` };
    const data = await resp.json();
    return { ...data, configured: true };
  } catch (err) {
    return { ok: false, configured: true, error: String(err?.message || err) };
  }
}

export async function fetchRoutineChart(limit = 30) {
  const baseUrl = getBridgeUrl();
  if (!baseUrl) return { ok: false, configured: false, error: 'SHEETS_BRIDGE_URL belum diatur.' };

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
    if (!resp.ok) return { ok: false, configured: true, error: `HTTP ${resp.status}` };
    const data = await resp.json();
    return { ...data, configured: true };
  } catch (err) {
    return { ok: false, configured: true, error: String(err?.message || err) };
  }
}

export async function postSheetAction(action, payload = {}) {
  const baseUrl = getBridgeUrl();
  if (!baseUrl) return { ok: false, configured: false, error: 'SHEETS_BRIDGE_URL belum diatur.' };

  const body = { ...payload, action };
  const secret = getBridgeSecret();
  if (secret) body.secret = secret;

  try {
    const resp = await fetchWithTimeout(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    if (!resp.ok) return { ok: false, configured: true, error: `HTTP ${resp.status}` };
    const data = await resp.json();
    return { ...data, configured: true };
  } catch (err) {
    return { ok: false, configured: true, error: String(err?.message || err) };
  }
}
