const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
const raw = await crypto.subtle.exportKey('raw', k.publicKey);
const jwk = await crypto.subtle.exportKey('jwk', k.privateKey);
console.log('VAPID_PUBLIC  =', Buffer.from(raw).toString('base64url'));
console.log('VAPID_PRIVATE =', jwk.d, '  (keep secret)');
