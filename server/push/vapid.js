import crypto from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

function toBase64Url(buffer) {
  return Buffer.from(buffer).toString('base64url');
}

export function generateVapidKeys() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    publicKey: toBase64Url(ecdh.getPublicKey()),
    privateKey: toBase64Url(ecdh.getPrivateKey()),
  };
}

export function getOrCreateVapidKeys({
  vapidFilePath,
  envPublicKey = '',
  envPrivateKey = '',
  subject = 'https://github.com/siewilly/Avia',
} = {}) {
  if (envPublicKey && envPrivateKey) {
    return { publicKey: envPublicKey, privateKey: envPrivateKey, subject };
  }

  if (vapidFilePath && existsSync(vapidFilePath)) {
    try {
      const parsed = JSON.parse(readFileSync(vapidFilePath, 'utf8'));
      if (parsed?.publicKey && parsed?.privateKey) {
        return { publicKey: parsed.publicKey, privateKey: parsed.privateKey, subject };
      }
    } catch {
      // Fall through and regenerate if file is corrupted
    }
  }

  const keys = generateVapidKeys();
  if (vapidFilePath) {
    mkdirSync(path.dirname(vapidFilePath), { recursive: true });
    writeFileSync(vapidFilePath, JSON.stringify(keys, null, 2), { mode: 0o600 });
    try {
      chmodSync(vapidFilePath, 0o600);
    } catch {
      // Ignore chmod failures on non-POSIX filesystems
    }
  }
  return { ...keys, subject };
}

function buildPrivateKeyObject(publicKeyBase64Url, privateKeyBase64Url) {
  const pub = Buffer.from(publicKeyBase64Url, 'base64url');
  if (pub.length !== 65 || pub[0] !== 0x04) {
    throw new Error('Invalid VAPID public key format');
  }
  const x = toBase64Url(pub.subarray(1, 33));
  const y = toBase64Url(pub.subarray(33, 65));
  let priv = Buffer.from(privateKeyBase64Url, 'base64url');
  if (priv.length < 32) {
    priv = Buffer.concat([Buffer.alloc(32 - priv.length), priv]);
  }
  const d = toBase64Url(priv);

  return crypto.createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', x, y, d },
    format: 'jwk',
  });
}

export function buildVapidAuthorization({
  endpoint,
  subject,
  publicKey,
  privateKey,
  nowSec = Math.floor(Date.now() / 1000),
}) {
  const audience = new URL(endpoint).origin;
  const header = toBase64Url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const payload = toBase64Url(
    JSON.stringify({
      aud: audience,
      exp: nowSec + 12 * 3600,
      sub: subject || 'https://github.com/siewilly/Avia',
    })
  );
  const unsigned = `${header}.${payload}`;
  const keyObject = buildPrivateKeyObject(publicKey, privateKey);
  const signature = crypto.sign('sha256', Buffer.from(unsigned), {
    key: keyObject,
    dsaEncoding: 'ieee-p1363',
  });
  const jwt = `${unsigned}.${toBase64Url(signature)}`;
  return `vapid t=${jwt}, k=${publicKey}`;
}
