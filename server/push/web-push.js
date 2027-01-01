import crypto from 'node:crypto';
import { buildVapidAuthorization } from './vapid.js';

const RECORD_SIZE = 4096;

/**
 * Encrypts a UTF-8 Web Push payload using RFC 8291 (aes128gcm) with built-in node:crypto.
 */
export function encryptWebPushPayload({ payloadText, p256dhBase64Url, authBase64Url }) {
  const uaPublic = Buffer.from(p256dhBase64Url, 'base64url');
  const authSecret = Buffer.from(authBase64Url, 'base64url');
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error('Invalid push subscription p256dh key');
  }
  if (authSecret.length !== 16) {
    throw new Error('Invalid push subscription auth secret');
  }

  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(uaPublic);
  const salt = crypto.randomBytes(16);

  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    uaPublic,
    asPublic,
  ]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));
  const cek = Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16)
  );
  const nonce = Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12)
  );

  // Append RFC 8188 final-record delimiter 0x02
  const plaintext = Buffer.concat([Buffer.from(String(payloadText), 'utf8'), Buffer.from([0x02])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(asPublic.length, 20);

  return Buffer.concat([header, asPublic, encrypted, authTag]);
}

export async function sendWebPushNotification({
  subscription,
  payload,
  vapid,
  ttlSec = 3600,
  fetchImpl = fetch,
}) {
  const payloadText = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const body = encryptWebPushPayload({
    payloadText,
    p256dhBase64Url: subscription.p256dh,
    authBase64Url: subscription.auth,
  });

  const authorization = buildVapidAuthorization({
    endpoint: subscription.endpoint,
    subject: vapid.subject,
    publicKey: vapid.publicKey,
    privateKey: vapid.privateKey,
  });

  try {
    const res = await fetchImpl(subscription.endpoint, {
      method: 'POST',
      headers: {
        TTL: String(ttlSec),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        Authorization: authorization,
        Urgency: 'high',
      },
      body,
    });

    if (!res.ok) {
      const detail = typeof res.text === 'function' ? await res.text().catch(() => '') : '';
      console.warn('Web Push rejected:', res.status, detail);
      return {
        ok: false,
        status: res.status,
        expired: res.status === 404 || res.status === 410,
        error: detail.slice(0, 160),
      };
    }

    let host = 'push-service';
    try {
      host = new URL(subscription.endpoint).host;
    } catch {
      // Ignore URL parse error
    }
    console.log('Web Push sent:', res.status, host);

    return {
      ok: true,
      status: res.status,
      expired: false,
    };
  } catch (err) {
    console.warn('Web Push delivery error:', err.message);
    return { ok: false, status: 0, expired: false, error: err.message };
  }
}
