import { sendPush } from './webpush.js';
import { parseWithAI } from './parse.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

// Only real push services, so the server cannot be used to call arbitrary URLs.
const HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/, /^jmt17\.google\.com$/];
export function validSub(s) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === 'https:' && HOSTS.some(h => h.test(u.hostname)) && s.endpoint.length < 1000
      && typeof s.keys.p256dh === 'string' && typeof s.keys.auth === 'string';
  } catch { return false; }
}
const validItem = i => i && typeof i.tag === 'string' && Number.isFinite(i.at) && Number.isFinite(i.expires)
  && typeof i.title === 'string' && typeof i.body === 'string' && typeof i.url === 'string';

async function api(request, env, path) {
  if (path === '/api/key') return json({ key: env.VAPID_PUBLIC });
  if (+request.headers.get('content-length') > 600_000) return json({ error: 'too large' }, 413);
  const body = await request.json().catch(() => null);

  if (path === '/api/parse' && request.method === 'POST') {
    if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: 'not allowed' }, 403);
    const text = typeof body?.text === 'string' ? body.text : '';
    if (!text || text.length > 4000) return json({ error: 'Send between 1 and 4000 characters.' }, 400);
    try {
      return json({ people: await parseWithAI(env, text) });
    } catch (e) {
      console.log('parse failed', e.message);
      return json({ error: 'The assistant is busy or today’s free AI limit is used up.' }, 503);
    }
  }

  const sub = body?.subscription;
    if (!validSub(sub)) return json({ error: `Push service not allowed: ${String(sub?.endpoint).split('/')[2]}` }, 400);

  if (path === '/api/welcome' && request.method === 'POST') {
    const res = await sendPush(sub, { title: 'Reminders are on 🎉', body: 'You will hear from us the day before and on the day.', tag: 'welcome', url: './' }, env, 600);
    return res.ok ? json({ ok: true }) : json({ error: 'push failed', status: res.status }, 502);
  }

  if (path === '/api/schedule' && request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM reminders WHERE endpoint = ?').bind(sub.endpoint).run();
    return json({ ok: true });
  }

  if (path === '/api/schedule' && request.method === 'PUT') {
    const items = (Array.isArray(body.items) ? body.items : []).filter(validItem).slice(0, 1000);
    const s = JSON.stringify({ endpoint: sub.endpoint, keys: sub.keys });
    // json_each keeps this to a few statements, within the free plan's per-request query limit.
    await env.DB.batch([
      env.DB.prepare('DELETE FROM reminders WHERE endpoint = ?').bind(sub.endpoint),
      env.DB.prepare(`INSERT OR IGNORE INTO reminders (endpoint, tag, sub, at, expires, title, body, url)
        SELECT ?1, value->>'tag', ?2, value->>'at', value->>'expires', substr(value->>'title', 1, 120), substr(value->>'body', 1, 200), substr(value->>'url', 1, 100)
        FROM json_each(?3)
        WHERE NOT EXISTS (SELECT 1 FROM sent WHERE sent.endpoint = ?1 AND sent.tag = value->>'tag')`)
        .bind(sub.endpoint, s, JSON.stringify(items)),
    ]);
    return json({ ok: true, count: items.length });
  }
  return json({ error: 'not found' }, 404);
}

export async function deliverDue(env, now = Date.now()) {
  await env.DB.prepare('DELETE FROM reminders WHERE expires <= ?').bind(now).run();
  // 15 per minute stays inside the free plan's subrequest limit.
  const { results } = await env.DB.prepare('SELECT * FROM reminders WHERE at <= ?1 AND locked <= ?1 ORDER BY at LIMIT 15').bind(now).all();
  for (const r of results) {
    const claim = await env.DB.prepare('UPDATE reminders SET locked = ?1 WHERE endpoint = ?2 AND tag = ?3 AND locked <= ?4')
      .bind(now + 120_000, r.endpoint, r.tag, now).run();
    if (!claim.meta.changes) continue;
    try {
      const res = await sendPush(JSON.parse(r.sub), { title: r.title, body: r.body, tag: r.tag, url: r.url }, env, (r.expires - now) / 1000);
      if (res.status === 404 || res.status === 410) {
        await env.DB.prepare('DELETE FROM reminders WHERE endpoint = ?').bind(r.endpoint).run();
      } else if (res.ok) {
        await env.DB.batch([
          env.DB.prepare('INSERT OR REPLACE INTO sent (endpoint, tag, expires) VALUES (?, ?, ?)').bind(r.endpoint, r.tag, r.expires),
          env.DB.prepare('DELETE FROM reminders WHERE endpoint = ? AND tag = ?').bind(r.endpoint, r.tag),
        ]);
      } else {
        console.log('push failed, will retry', res.status);
      }
    } catch (e) {
      console.log('push error, will retry', e.message);
    }
  }
  await env.DB.prepare('DELETE FROM sent WHERE expires <= ?').bind(now).run();
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) return api(request, env, pathname);
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(deliverDue(env));
  },
};
