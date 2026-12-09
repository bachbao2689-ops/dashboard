const ALLOWED_HOSTS = new Set([
  'web.push.apple.com',
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
]);

function isAllowedEndpoint(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
    return ALLOWED_HOSTS.has(url.hostname) || /^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname);
  } catch {
    return false;
  }
}

const b64uEncode = bytes => {
  let str = '';
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const b64uDecode = str => {
  const norm = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = '='.repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(norm + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const concat = (...arrays) => {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
};

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info },
    key,
    length * 8
  );
  return new Uint8Array(bits);
}

async function signVapidJwt(audience, subject, publicKeyB64u, privateKeyB64u) {
  const pubBytes = b64uDecode(publicKeyB64u);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) throw new Error('Invalid VAPID public key');
  const x = b64uEncode(pubBytes.slice(1, 33));
  const y = b64uEncode(pubBytes.slice(33, 65));
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, d: privateKeyB64u, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const enc = new TextEncoder();
  const header = b64uEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const payload = b64uEncode(enc.encode(JSON.stringify({ aud: audience, exp, sub: subject })));
  const unsigned = `${header}.${payload}`;
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned))
  );
  return `${unsigned}.${b64uEncode(sig)}`;
}

async function encryptPayload(plaintext, p256dhB64u, authB64u) {
  const enc = new TextEncoder();
  const uaPublicBytes = b64uDecode(p256dhB64u);
  const authSecret = b64uDecode(authB64u);

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const serverKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const serverPublicBytes = new Uint8Array(
    await crypto.subtle.exportKey('raw', serverKeyPair.publicKey)
  );
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaPublicKey }, serverKeyPair.privateKey, 256)
  );

  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublicBytes, serverPublicBytes);
  const ikm = await hkdf(authSecret, sharedSecret, keyInfo, 32);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const padded = concat(enc.encode(plaintext), new Uint8Array([0x02]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, padded)
  );

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096, false);
  return concat(salt, rs, new Uint8Array([serverPublicBytes.length]), serverPublicBytes, ciphertext);
}

async function deliverOne(db, config, sub, payloadJson) {
  if (!isAllowedEndpoint(sub.endpoint)) return { ok: false, status: 400 };
  const audience = new URL(sub.endpoint).origin;
  const jwt = await signVapidJwt(audience, config.subject, config.public_key, config.private_key);
  const body = await encryptPayload(payloadJson, sub.p256dh, sub.auth);
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${jwt}, k=${config.public_key}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    },
    body,
  });
  if (res.status === 404 || res.status === 410) {
    await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1').bind(sub.endpoint).run().catch(() => {});
  }
  return { ok: res.ok, status: res.status };
}

export async function sendWebPushToUsers(db, userIds, payload) {
  const uniqueIds = [...new Set(userIds.map(Number).filter(n => Number.isSafeInteger(n) && n > 0))];
  if (!uniqueIds.length) return { sent: 0, failed: 0 };
  const config = await db.prepare('SELECT public_key, private_key, subject, enabled FROM dashboard_push_config WHERE id = 1').first();
  if (!config || !config.enabled || !config.public_key || !config.private_key) return { sent: 0, failed: 0 };

  const { results: subs } = await db.prepare(
    'SELECT endpoint, p256dh, auth, user_id FROM push_subscriptions WHERE user_id IN (SELECT value FROM json_each(?1))'
  ).bind(JSON.stringify(uniqueIds)).all();
  if (!subs.length) return { sent: 0, failed: 0 };

  const payloadJson = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  await Promise.all(subs.map(async sub => {
    try {
      const r = await deliverOne(db, config, sub, payloadJson);
      if (r.ok) sent++;
      else failed++;
    } catch {
      failed++;
    }
  }));
  return { sent, failed };
}
