/**
 * Cloudflare Pages Function: /api/kick
 *
 * 1) GET /api/kick?slug=<channel_slug>
 *    يجلب chatroom.id و channel_id لقناة Kick بدون مشاكل CORS في المتصفح.
 *
 * 2) GET /api/kick?action=realtime
 *    يتفاوض مع web.kick.com للحصول على بيانات الاتصال المباشر (Centrifugo أو Pusher)
 *    ويجلب توكن اتصال مجهول (بدون تسجيل دخول أو OAuth) لـ Centrifugo عند الحاجة.
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  'Content-Type': 'application/json; charset=utf-8',
};

const BROWSER_HEADERS = {
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8',
  'Origin': 'https://kick.com',
  'Referer': 'https://kick.com/',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS_HEADERS, ...extraHeaders },
  });
}

async function fetchJson(url, options = {}, timeoutMs = 7000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: ctl.signal });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (_) {
      parsed = null;
    }
    return { ok: res.ok, status: res.status, data: parsed, raw: text };
  } finally {
    clearTimeout(timer);
  }
}

async function handleLookup(slug) {
  if (!/^[A-Za-z0-9_-]{1,50}$/.test(slug)) {
    return json({ ok: false, error: 'invalid_slug' }, 400);
  }

  let lastStatus = 502;
  let lastError = 'lookup_failed';

  for (const version of ['v2', 'v1']) {
    try {
      const r = await fetchJson(
        `https://kick.com/api/${version}/channels/${encodeURIComponent(slug)}`,
        { headers: BROWSER_HEADERS }
      );
      if (r.ok && r.data) {
        const chatroomId = r.data.chatroom && r.data.chatroom.id;
        const channelId = r.data.id || (r.data.chatroom && r.data.chatroom.channel_id) || null;
        if (chatroomId) {
          return json(
            {
              ok: true,
              slug,
              chatroom_id: String(chatroomId),
              channel_id: channelId ? String(channelId) : null,
              source: version,
            },
            200,
            { 'Cache-Control': 'public, max-age=600' }
          );
        }
        lastError = 'no_chatroom';
      } else {
        lastStatus = r.status || 502;
        lastError = `http_${lastStatus}`;
      }
    } catch (e) {
      lastError = e && e.name === 'AbortError' ? 'timeout' : 'network_error';
    }
  }

  return json({ ok: false, status: lastStatus, error: lastError }, 502, {
    'Cache-Control': 'no-store',
  });
}

function extractRealtimeConfig(payload) {
  const out = {
    centrifugoUrl: '',
    centrifugoToken: '',
    pusherKey: '',
    pusherCluster: 'us2',
    provider: '',
  };
  if (!payload || typeof payload !== 'object') return out;
  const d = payload.data && typeof payload.data === 'object' ? payload.data : payload;

  if (d.provider) out.provider = String(d.provider).toLowerCase();

  // شكل الاستجابة: data.centrifugo.{url, token}
  if (d.centrifugo && typeof d.centrifugo === 'object') {
    if (d.centrifugo.url) out.centrifugoUrl = String(d.centrifugo.url);
    if (d.centrifugo.token) out.centrifugoToken = String(d.centrifugo.token);
    if (!out.provider) out.provider = 'centrifugo';
  }

  // شكل الاستجابة: data.connections[]
  if (Array.isArray(d.connections)) {
    for (const conn of d.connections) {
      const prov = String((conn && conn.provider) || '').toLowerCase();
      const cred = (conn && conn.credentials) || {};
      if (prov === 'centrifugo' && cred.url && !out.centrifugoUrl) {
        out.centrifugoUrl = String(cred.url);
        if (cred.token) out.centrifugoToken = String(cred.token);
        if (!out.provider) out.provider = 'centrifugo';
      } else if (prov === 'pusher' && cred.key && !out.pusherKey) {
        out.pusherKey = String(cred.key);
        if (cred.cluster) out.pusherCluster = String(cred.cluster);
      }
    }
  }

  // شكل الاستجابة: data.pusher.{key, cluster}
  if (d.pusher && typeof d.pusher === 'object') {
    if (d.pusher.key && !out.pusherKey) out.pusherKey = String(d.pusher.key);
    if (d.pusher.cluster) out.pusherCluster = String(d.pusher.cluster);
    if (!out.provider && out.pusherKey) out.provider = 'pusher';
  }

  return out;
}

async function handleRealtime() {
  let cfg = {
    centrifugoUrl: '',
    centrifugoToken: '',
    pusherKey: '',
    pusherCluster: 'us2',
    provider: '',
  };

  // 1) التفاوض لمعرفة المزود (Centrifugo أو Pusher)
  const negotiationEndpoints = [
    { url: 'https://web.kick.com/api/v1/realtime/connection', method: 'POST' },
    { url: 'https://web.kick.com/api/v1/realtime/connection', method: 'GET' },
    { url: 'https://kick.com/api/v1/realtime/connection', method: 'POST' },
  ];

  let lastStatus = 502;
  for (const ep of negotiationEndpoints) {
    try {
      const opts = {
        method: ep.method,
        headers: { ...BROWSER_HEADERS, 'Content-Type': 'application/json' },
      };
      if (ep.method === 'POST') opts.body = JSON.stringify({});
      const r = await fetchJson(ep.url, opts);
      lastStatus = r.status || lastStatus;
      if (r.ok && r.data) {
        const parsed = extractRealtimeConfig(r.data);
        if (parsed.centrifugoUrl || parsed.pusherKey) {
          cfg = parsed;
          break;
        }
      }
    } catch (_) {}
  }

  // 2) طلب توكن اتصال مجهول لـ Centrifugo إذا كان الرابط موجوداً بدون توكن
  if (cfg.centrifugoUrl && !cfg.centrifugoToken) {
    try {
      const authRes = await fetchJson(
        'https://web.kick.com/api/v1/realtime/auth/connection',
        {
          method: 'POST',
          headers: { ...BROWSER_HEADERS, 'Content-Type': 'application/json' },
          body: JSON.stringify({ client_id: crypto.randomUUID() }),
        }
      );
      if (authRes.ok && authRes.data) {
        const ad = authRes.data.data || authRes.data;
        if (ad && ad.token) cfg.centrifugoToken = String(ad.token);
      }
    } catch (_) {}
  }

  if (cfg.centrifugoUrl || cfg.pusherKey) {
    return json({ ok: true, ...cfg }, 200, { 'Cache-Control': 'no-store' });
  }

  return json(
    { ok: false, status: lastStatus, error: 'realtime_negotiation_failed' },
    502,
    { 'Cache-Control': 'no-store' }
  );
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const action = (url.searchParams.get('action') || '').toLowerCase();
  const slug = (url.searchParams.get('slug') || '').trim().toLowerCase();

  if (action === 'realtime') {
    return handleRealtime();
  }
  if (slug) {
    return handleLookup(slug);
  }
  return json({ ok: false, error: 'missing_slug_or_action' }, 400);
}
