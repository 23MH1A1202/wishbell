// Checks the worker against an in-memory SQLite database and a fake push service that really decrypts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createECDH, hkdfSync, createDecipheriv, randomBytes } from 'node:crypto';
import worker, { deliverDue, validSub } from '../worker/index.js';
import { b64u, unb64u } from '../worker/webpush.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
  });
  return { prepare: stmt, batch: async list => { for (const s of list) await s.run(); }, raw: db };
}

const phone = createECDH('prime256v1'); phone.generateKeys();
const auth = randomBytes(16);
const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: b64u(phone.getPublicKey()), auth: b64u(auth) } };

function decrypt(body) {
  const buf = Buffer.from(body), salt = buf.subarray(0, 16), len = buf[20], server = buf.subarray(21, 21 + len), data = buf.subarray(21 + len);
  const ikm = Buffer.from(hkdfSync('sha256', phone.computeSecret(server), auth, Buffer.concat([Buffer.from('WebPush: info\0'), phone.getPublicKey(), server]), 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(data.subarray(-16));
  const out = Buffer.concat([d.update(data.subarray(0, -16)), d.final()]);
  return JSON.parse(out.subarray(0, -1).toString());
}

test('schedule, deliver once, retry failures, survive re-sync', async () => {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const env = {
    DB: d1(), VAPID_SUBJECT: 'mailto:t@example.com',
    VAPID_PUBLIC: b64u(await crypto.subtle.exportKey('raw', keys.publicKey)),
    VAPID_PRIVATE: (await crypto.subtle.exportKey('jwk', keys.privateKey)).d,
  };
  const got = [];
  let status = 500;
  globalThis.fetch = async (url, o) => {
    const [, jwt] = o.headers.authorization.match(/t=([^,]+)/);
    const [h, c, s] = jwt.split('.');
    assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, keys.publicKey, unb64u(s), new TextEncoder().encode(`${h}.${c}`)));
    if (status === 201) got.push(decrypt(o.body));
    return new Response(null, { status });
  };
  const now = Date.now();
  const item = { tag: 'a:eve', at: now - 1000, expires: now + 3600_000, title: "Tomorrow: Ravi's birthday", body: 'Ravi turns 22.', url: './?p=a' };
  const later = { ...item, tag: 'a:day', at: now + 3000_000 };
  const put = () => worker.fetch(new Request('https://x/api/schedule', { method: 'PUT', body: JSON.stringify({ subscription, items: [item, later] }) }), env);
  assert.equal((await put()).status, 200);

  await deliverDue(env, now);
  assert.equal(got.length, 0);
  status = 201;
  await deliverDue(env, now + 180_000);
  assert.equal(got.length, 1);
  assert.equal(got[0].title, item.title);
  await put();
  await deliverDue(env, now + 360_000);
  assert.equal(got.length, 1, 'no duplicate after re-sync');
  status = 410;
  await deliverDue(env, now + 3100_000);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) n FROM reminders').get().n, 0, 'dead subscription removed');
});

test('rejects endpoints that are not push services', () => {
  assert.equal(validSub({ ...subscription, endpoint: 'https://evil.example/x' }), false);
});
