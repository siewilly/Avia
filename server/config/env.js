import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

export function loadEnv(envFilePath = path.resolve(process.cwd(), '.env')) {
  if (!existsSync(envFilePath)) return;
  const raw = readFileSync(envFilePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function getOrCreateAppSecret(secretFilePath = path.resolve(process.cwd(), 'data', '.secret')) {
  const fromEnv = process.env.APP_SECRET?.trim();
  if (fromEnv) return fromEnv;

  if (existsSync(secretFilePath)) {
    const existing = readFileSync(secretFilePath, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }

  mkdirSync(path.dirname(secretFilePath), { recursive: true });
  const generated = crypto.randomBytes(32).toString('hex');
  writeFileSync(secretFilePath, generated, { mode: 0o600 });
  try {
    chmodSync(secretFilePath, 0o600);
  } catch {
    // Ignore chmod failures on filesystems that do not support POSIX modes
  }
  return generated;
}
