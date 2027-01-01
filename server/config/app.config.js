import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..', '..');

export function createAppConfig(overrides = {}) {
  return {
    HOST: process.env.HOST || '127.0.0.1',
    PORT: Number(process.env.PORT) || 5000,
    DB_PATH: process.env.DB_PATH || path.join(ROOT_DIR, 'data', 'avia.db'),
    PUBLIC_DIR: path.join(ROOT_DIR, 'public'),
    SECRET_FILE: path.join(ROOT_DIR, 'data', '.secret'),
    VAPID_FILE: path.join(ROOT_DIR, 'data', '.vapid.json'),
    VAPID_PUBLIC_KEY: (process.env.VAPID_PUBLIC_KEY || '').trim(),
    VAPID_PRIVATE_KEY: (process.env.VAPID_PRIVATE_KEY || '').trim(),
    VAPID_SUBJECT: (process.env.VAPID_SUBJECT || 'mailto:avia@feeding-center.local').trim(),
    REMINDER_SCHEDULER_MS: Number(process.env.REMINDER_SCHEDULER_MS) || 60000,
    TRUST_PROXY: String(process.env.TRUST_PROXY || 'false').toLowerCase() === 'true',
    PREVIEW_MODE: String(process.env.PREVIEW_MODE || 'false').toLowerCase() === 'true',
    CORS_ORIGIN: (process.env.CORS_ORIGIN || '').trim(),
    INTEGRATION_API_KEY: (process.env.INTEGRATION_API_KEY || '').trim(),
    WEBHOOK_URL: (process.env.WEBHOOK_URL || '').trim(),
    WEBHOOK_SECRET: (process.env.WEBHOOK_SECRET || '').trim(),
    FIREBASE_DATABASE_URL: (process.env.FIREBASE_DATABASE_URL || '').trim().replace(/\/+$/, ''),
    FIREBASE_AUTH_TOKEN: (process.env.FIREBASE_AUTH_TOKEN || '').trim(),
    USER_COOKIE_NAME: 'avia_user_sid',
    USER_SESSION_TTL_MS: 30 * 24 * 60 * 60 * 1000,
    ADMIN_COOKIE_NAME: 'avia_admin_sid',
    ADMIN_SESSION_TTL_MS: 7 * 24 * 60 * 60 * 1000,
    MAX_FEEDS_PER_MEAL_BY_IP: 6,
    MAX_PETS_PER_DAY_BY_IP: 40,
    MAX_REGISTERS_PER_IP_PER_HOUR: 3,
    LOGIN_MAX_FAILS_PER_WINDOW: 10,
    LOGIN_WINDOW_MS: 10 * 60 * 1000,
    SSE_HEARTBEAT_MS: 25000,
    MAX_JSON_BODY_BYTES: 16384,
    ...overrides,
  };
}
