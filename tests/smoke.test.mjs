import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { encryptWebPushPayload } from '../server/push/web-push.js';
import { setUserAdminRole } from '../server/repositories/user.repo.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function extractCookieValue(res, name) {
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const header of list) {
    const first = header.split(';')[0];
    const eq = first.indexOf('=');
    if (eq > 0 && first.slice(0, eq).trim() === name) {
      return { value: first.slice(eq + 1).trim(), raw: header };
    }
  }
  return null;
}

function collectSseEvents(url) {
  const events = [];
  let buffer = '';
  let req = null;

  const ready = new Promise((resolve, reject) => {
    req = http.get(url, (res) => {
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buffer += chunk;
        while (buffer.includes('\n\n')) {
          const idx = buffer.indexOf('\n\n');
          const block = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          let eventName = 'message';
          let dataRaw = '';
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            if (line.startsWith('data:')) dataRaw += line.slice(5).trim();
          }
          if (dataRaw) {
            const parsed = JSON.parse(dataRaw);
            events.push({ event: eventName, data: parsed });
            if (eventName === 'connected') resolve();
          }
        }
      });
    });
    req.on('error', reject);
  });

  return {
    ready,
    events,
    close: () => {
      if (req) req.destroy();
    },
  };
}

async function waitForEvent(events, name, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = events.find((item) => item.event === name);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`Timed out waiting for SSE event "${name}"`);
}

function listPublicRoutes(dir, prefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      if (entry.name === 'assets') continue;
      out.push(...listPublicRoutes(path.join(dir, entry.name), rel));
    } else {
      out.push(rel);
    }
  }
  return out;
}

// 1. Static import resolution across all frontend JS files
{
  const jsFiles = [];
  function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.js')) jsFiles.push(p);
    }
  }
  walk(PUBLIC_DIR);
  for (const file of jsFiles) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      const target = path.resolve(path.dirname(file), m[1]);
      assert.equal(fs.existsSync(target), true, `Broken import in ${file} -> ${m[1]}`);
    }
  }
  console.log(`PASS 1: All relative imports resolved across ${jsFiles.length} frontend JS files`);
}

// 2. storage.js SecurityError fallback test
{
  globalThis.window = {
    get localStorage() {
      throw new Error('SecurityError');
    },
  };
  const { safeGetItem, safeSetItem } = await import('../public/js/core/storage.js');
  assert.equal(safeGetItem('k'), null);
  safeSetItem('k', 42);
  assert.equal(safeGetItem('k'), '42');
  delete globalThis.window;
  console.log('PASS 2: storage.js fallback on SecurityError');
}

// 3. time.js countdown & boundary test
{
  const time = await import('../public/js/core/time.js');
  assert.equal(time.formatCountdown(180000), '03:00');
  assert.equal(time.formatCountdown(61001), '01:02');
  assert.equal(time.formatCountdown(0), '00:00');
  assert.equal(time.getActiveMeal(Date.parse('2027-01-01T18:30:00+08:00'))?.id, 'dinner');
  assert.equal(time.getActiveMeal(Date.parse('2027-01-01T15:00:00+08:00')), undefined);
  console.log('PASS 3: time.js boundaries & formatCountdown');
}

// 4. pet-animator.js Bug #4 queue regression test
{
  const rafCbs = [];
  let sounds = 0;
  let fakeNow = 0;
  globalThis.window = { innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
  globalThis.Image = class { set src(_v) {} };
  globalThis.requestAnimationFrame = (cb) => { rafCbs.push(cb); return rafCbs.length; };
  globalThis.performance = { now: () => fakeNow };
  const petEl = {
    src: '',
    style: { setProperty(k, v) { this[k] = v; } },
    classList: { toggle(c, v) { this[c] = v; } },
    offsetWidth: 100,
    getBoundingClientRect: () => ({ width: 200 }),
    addEventListener: () => {},
  };
  const { createPetAnimator } = await import('../public/obs/js/pet-animator.js');
  const anim = createPetAnimator({ petEl, audioPlayer: { play: () => { sounds += 1; } } });
  fakeNow = 100; rafCbs.shift()(100);
  fakeNow = 1000; anim.triggerFeed(); anim.triggerFeed(); anim.triggerHappy();
  assert.equal(anim.getState().mode, 'eat');
  assert.equal(anim.getState().pendingFeeds, 1);
  fakeNow = 4000; rafCbs.shift()(4000);
  assert.equal(anim.getState().mode, 'eat');
  assert.equal(anim.getState().pendingFeeds, 0);
  fakeNow = 7000; rafCbs.shift()(7000);
  assert.equal(anim.getState().mode, 'happy');
  fakeNow = 9000; rafCbs.shift()(9000);
  assert.equal(anim.getState().mode, 'idle');
  fakeNow = 10000; anim.triggerFeed();
  fakeNow = 13000; rafCbs.shift()(13000);
  assert.equal(anim.getState().mode, 'happy');
  assert.equal(sounds, 3);
  // Test level-up celebration queued while in happy
  anim.triggerCelebration();
  assert.equal(anim.getState().pendingCelebrations, 1);
  fakeNow = 15000; rafCbs.shift()(15000);
  assert.equal(anim.getState().mode, 'happy');
  assert.equal(anim.getState().pendingCelebrations, 0);
  fakeNow = 17000; rafCbs.shift()(17000);
  assert.equal(anim.getState().mode, 'idle');
  delete globalThis.window;
  delete globalThis.Image;
  console.log('PASS 4: pet-animator.js eat priority, queue, and celebration regression');
}

// 5. Full API + Registration + Login Lockout + User/IP Quotas + SSE + Admin Auth integration test
let mockNow = Date.parse('2027-01-01T17:10:00+08:00');
const { server, db, close } = createApp({
  configOverrides: { DB_PATH: ':memory:', HOST: '127.0.0.1', PORT: 0 },
  secret: 'test-secret-key-for-smoke-tests-0123456789',
  nowFn: () => mockNow,
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;
const sseObs = collectSseEvents(`${baseUrl}/api/events/stream?channel=obs`);

try {
  await sseObs.ready;

  // Static routes + 301 + 405
  const staticRoutes = [
    '/',
    '/obs/',
    '/obs/?embed=home',
    '/obs/assets/idle_01.png',
    '/obs/assets/feed-notification.wav',
    ...listPublicRoutes(PUBLIC_DIR),
  ];
  for (const r of new Set(staticRoutes)) {
    const res = await fetch(`${baseUrl}${r}`);
    assert.equal(res.status, 200, `Expected 200 for ${r}, got ${res.status}`);
  }
  const redirRes = await fetch(`${baseUrl}/obs?embed=home`, { redirect: 'manual' });
  assert.equal(redirRes.status, 301);
  assert.equal(redirRes.headers.get('location'), '/obs/?embed=home');
  const authRedir = await fetch(`${baseUrl}/auth?mode=register`, { redirect: 'manual' });
  assert.equal(authRedir.status, 301);
  assert.equal(authRedir.headers.get('location'), '/auth/?mode=register');
  const postRoot = await fetch(`${baseUrl}/`, { method: 'POST' });
  assert.equal(postRoot.status, 405);
  const previewOff = await fetch(`${baseUrl}/api/preview/anytime`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true }),
  });
  assert.equal(previewOff.status, 404);
  const intOff = await fetch(`${baseUrl}/api/integrations/pet`, { method: 'POST' });
  assert.equal(intOff.status, 404);
  const homeHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  assert.equal(homeHtml.includes('id="adminToggle"'), false, 'Homepage must not have adminToggle button');
  assert.equal(homeHtml.includes('id="adminPanel"'), false, 'Homepage must not have inline adminPanel');
  console.log(`PASS 5: ${new Set(staticRoutes).size} static routes, 301 redirects (/obs, /auth), 405, no homepage admin UI, and optional endpoints disabled by default`);

  // Unauthenticated access checks
  const unauthQuota = await (await fetch(`${baseUrl}/api/quota`)).json();
  assert.equal(unauthQuota.authenticated, false);
  const unauthFeed = await fetch(`${baseUrl}/api/feeds`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ food: '胡蘿蔔' }),
  });
  assert.equal(unauthFeed.status, 401);
  assert.equal((await unauthFeed.json()).code, 'AUTH_REQUIRED');
  const unauthPet = await fetch(`${baseUrl}/api/pets`, { method: 'POST' });
  assert.equal(unauthPet.status, 401);
  assert.equal((await unauthPet.json()).code, 'AUTH_REQUIRED');
  console.log('PASS 6: Unauthenticated feed/pet blocked with 401 AUTH_REQUIRED');

  // Register without nickname must fail with 400 INVALID_NICKNAME
  const missingNick = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'user_nonick', nickname: '   ', password: 'password1' }),
  });
  assert.equal(missingNick.status, 400);
  assert.equal((await missingNick.json()).code, 'INVALID_NICKNAME');

  // Register user 1 + duplicate check + IP hourly register limit (3/hr)
  const r1 = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'user_one', nickname: '一號飼養員', password: 'password1' }),
  });
  assert.equal(r1.status, 201);
  const u1CookieObj = extractCookieValue(r1, 'avia_user_sid');
  assert.ok(u1CookieObj);
  assert.match(u1CookieObj.raw, /HttpOnly/i);
  const u1Cookie = `avia_user_sid=${u1CookieObj.value}`;

  const dupReg = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'USER_ONE', nickname: '重複暱稱', password: 'password1' }),
  });
  assert.equal(dupReg.status, 409);

  const r2 = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'user_two', nickname: '二號飼養員', password: 'password2' }),
  });
  assert.equal(r2.status, 201);
  const u2Cookie = `avia_user_sid=${extractCookieValue(r2, 'avia_user_sid').value}`;

  const r3 = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'user_three', nickname: '三號飼養員', password: 'password3' }),
  });
  assert.equal(r3.status, 201);
  const u3Cookie = `avia_user_sid=${extractCookieValue(r3, 'avia_user_sid').value}`;

  const r4 = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'user_four', nickname: '四號飼養員', password: 'password4' }),
  });
  assert.equal(r4.status, 429);
  assert.equal((await r4.json()).code, 'REGISTER_RATE_LIMIT');
  console.log('PASS 7: Required nickname 400, register cookie, duplicate 409, and IP 3/hr rate limit');

  // Login failure lockout test (10 fails -> 429)
  for (let i = 0; i < 10; i += 1) {
    const fail = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user_one', password: 'wrong' }),
    });
    assert.equal(fail.status, 401);
  }
  const locked = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'user_one', password: 'password1' }),
  });
  assert.equal(locked.status, 429);
  assert.equal((await locked.json()).code, 'LOGIN_LOCKED');

  // Advance 11 minutes to unlock login
  mockNow += 11 * 60 * 1000;
  const okLoginUser = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'user_one', password: 'password1' }),
  });
  assert.equal(okLoginUser.status, 200);
  console.log('PASS 8: Login brute-force lockout (10 fails) and unlock after window');

  // Feed quotas: user_one feeds 3 times (IP total = 3), cooldown enforced, spoofed nickname ignored
  for (let i = 0; i < 3; i += 1) {
    const res = await fetch(`${baseUrl}/api/feeds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: u1Cookie },
      body: JSON.stringify({ food: '胡蘿蔔', nickname: '偽造暱稱', message: `feed ${i + 1}` }),
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.feedQuota.remaining, 2 - i);
    assert.equal(data.event.nickname, '一號飼養員');
    if (i === 0) {
      assert.equal('user_id' in data.event, false);
      assert.equal('ip_hash' in data.event, false);
      await waitForEvent(sseObs.events, 'feed');
      // Immediate retry blocked by cooldown
      const cd = await fetch(`${baseUrl}/api/feeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: u1Cookie },
        body: JSON.stringify({ food: '小點心' }),
      });
      assert.equal(cd.status, 429);
      assert.equal((await cd.json()).code, 'COOLDOWN');
      // Meanwhile user_two on same IP is NOT blocked by user_one's 3-min cooldown!
      const u2First = await fetch(`${baseUrl}/api/feeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: u2Cookie },
        body: JSON.stringify({ food: '日常飼料' }),
      });
      assert.equal(u2First.status, 201);
    }
    mockNow += 181000;
  }
  // user_two completes remaining 2 feeds (IP total now = 6)
  for (let i = 0; i < 2; i += 1) {
    const res = await fetch(`${baseUrl}/api/feeds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: u2Cookie },
      body: JSON.stringify({ food: '小點心' }),
    });
    assert.equal(res.status, 201);
    mockNow += 181000;
  }
  // user_three on same IP is blocked by IP anti-alt meal cap (6)
  const u3Blocked = await fetch(`${baseUrl}/api/feeds`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: u3Cookie },
    body: JSON.stringify({ food: '日常飼料' }),
  });
  assert.equal(u3Blocked.status, 429);
  assert.equal((await u3Blocked.json()).code, 'QUOTA_EXHAUSTED');
  console.log('PASS 9: Per-user feed 3/meal + cooldown, and IP anti-alt 6/meal cap');

  // Pet quota: 10s cooldown + 20/day limit
  const p1 = await fetch(`${baseUrl}/api/pets`, { method: 'POST', headers: { Cookie: u1Cookie } });
  assert.equal(p1.status, 201);
  assert.equal((await p1.json()).petQuota.remaining, 19);
  await waitForEvent(sseObs.events, 'pet');
  const pCd = await fetch(`${baseUrl}/api/pets`, { method: 'POST', headers: { Cookie: u1Cookie } });
  assert.equal(pCd.status, 429);
  assert.equal((await pCd.json()).code, 'PET_COOLDOWN');
  for (let i = 1; i < 20; i += 1) {
    mockNow += 11000;
    const pRes = await fetch(`${baseUrl}/api/pets`, { method: 'POST', headers: { Cookie: u1Cookie } });
    assert.equal(pRes.status, 201);
  }
  mockNow += 11000;
  const p21 = await fetch(`${baseUrl}/api/pets`, { method: 'POST', headers: { Cookie: u1Cookie } });
  assert.equal(p21.status, 429);
  assert.equal((await p21.json()).code, 'PET_QUOTA_EXHAUSTED');
  console.log('PASS 10: Pet 10s cooldown + 20/day cap + SSE pet event');

  // Admin role assigned manually on registered user accounts + meal confirmations + SSE meal_confirmed
  const unauthConfirm = await fetch(`${baseUrl}/api/admin/confirmations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mealId: 'dinner' }),
  });
  assert.equal(unauthConfirm.status, 401);

  // Regular registered user cannot access admin endpoints or login to /api/admin/login
  const nonAdminConfirm = await fetch(`${baseUrl}/api/admin/confirmations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: u1Cookie },
    body: JSON.stringify({ mealId: 'dinner' }),
  });
  assert.equal(nonAdminConfirm.status, 403);
  assert.equal((await nonAdminConfirm.json()).code, 'FORBIDDEN');

  const nonAdminLogin = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'user_one', password: 'password1' }),
  });
  assert.equal(nonAdminLogin.status, 403);
  assert.equal((await nonAdminLogin.json()).code, 'NOT_ADMIN');

  // Grant admin manually on server side to registered user_one
  setUserAdminRole(db, { username: 'user_one', isAdmin: true });
  const meAfterGrant = await (await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: u1Cookie } })).json();
  assert.equal(meAfterGrant.user.isAdmin, true);

  const okAdminLogin = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'user_one', password: 'password1' }),
  });
  assert.equal(okAdminLogin.status, 200);
  const adminCookie = `avia_user_sid=${extractCookieValue(okAdminLogin, 'avia_user_sid').value}`;

  const confirmRes = await fetch(`${baseUrl}/api/admin/confirmations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ mealId: 'dinner' }),
  });
  assert.equal(confirmRes.status, 200);
  await waitForEvent(sseObs.events, 'meal_confirmed');

  // Revoking admin immediately blocks existing session
  setUserAdminRole(db, { username: 'user_one', isAdmin: false });
  const revokedConfirm = await fetch(`${baseUrl}/api/admin/confirmations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ mealId: 'lunch' }),
  });
  assert.equal(revokedConfirm.status, 403);

  const logoutAdminRes = await fetch(`${baseUrl}/api/admin/logout`, {
    method: 'POST',
    headers: { Cookie: adminCookie },
  });
  assert.equal(logoutAdminRes.status, 200);
  const afterLogoutConfirm = await fetch(`${baseUrl}/api/admin/confirmations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ mealId: 'lunch' }),
  });
  assert.equal(afterLogoutConfirm.status, 401);
  console.log('PASS 11: Registered user manual admin grant/revoke, login, meal confirmation, SSE broadcast, and logout');
} finally {
  sseObs.close();
  await close();
}

// 12. PREVIEW_MODE toggle test (outside meal hours 15:00 Taipei)
{
  let previewNow = Date.parse('2027-01-01T15:00:00+08:00');
  const pApp = createApp({
    configOverrides: { DB_PATH: ':memory:', HOST: '127.0.0.1', PORT: 0, PREVIEW_MODE: true },
    secret: 'test-secret-key-for-preview-tests-0123456789',
    nowFn: () => previewNow,
  });
  await new Promise((resolve) => pApp.server.listen(0, '127.0.0.1', resolve));
  const pUrl = `http://127.0.0.1:${pApp.server.address().port}`;
  try {
    const reg = await fetch(`${pUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'preview_user', nickname: '預覽測試員', password: 'password1' }),
    });
    assert.equal(reg.status, 201);
    const cookie = `avia_user_sid=${extractCookieValue(reg, 'avia_user_sid').value}`;

    // Off by default -> still blocked outside meal hours
    const blocked = await fetch(`${pUrl}/api/feeds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ food: '胡蘿蔔' }),
    });
    assert.equal(blocked.status, 400);

    // Enable anytime toggle -> unlimited feeds at 15:00 with no cooldown or quota cap
    const onRes = await fetch(`${pUrl}/api/preview/anytime`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(onRes.status, 200);
    assert.equal((await onRes.json()).anytimeFeed, true);

    for (let i = 0; i < 5; i += 1) {
      const feedOk = await fetch(`${pUrl}/api/feeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ food: '胡蘿蔔' }),
      });
      assert.equal(feedOk.status, 201);
      const feedData = await feedOk.json();
      assert.equal(feedData.feedQuota.unlimited, true);
      assert.equal(feedData.feedQuota.canFeed, true);
    }

    // Disable again -> back to 400 outside meal hours
    await fetch(`${pUrl}/api/preview/anytime`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    });
    previewNow += 181000;
    const blockedAgain = await fetch(`${pUrl}/api/feeds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ food: '胡蘿蔔' }),
    });
    assert.equal(blockedAgain.status, 400);
    console.log('PASS 12: PREVIEW_MODE anytime toggle enables unlimited off-hours feeding with no cooldown');
  } finally {
    await pApp.close();
  }
}

// 13. Integration adapters (API key, CORS, Firebase RTDB mirror, Webhook signature)
{
  const outboundCalls = [];
  const mockFetch = async (url, init = {}) => {
    outboundCalls.push({ url: String(url), method: init.method || 'GET', headers: init.headers || {}, body: init.body });
    return { ok: true, status: 200 };
  };

  const intApp = createApp({
    configOverrides: {
      DB_PATH: ':memory:',
      HOST: '127.0.0.1',
      PORT: 0,
      CORS_ORIGIN: 'https://frontend.example.com',
      INTEGRATION_API_KEY: 'ext-key-12345',
      WEBHOOK_URL: 'https://hook.example.com/events',
      WEBHOOK_SECRET: 'hook-secret',
      FIREBASE_DATABASE_URL: 'https://example-rtdb.firebaseio.com',
      FIREBASE_AUTH_TOKEN: 'dummy-token',
    },
    secret: 'test-secret-key-for-integration-0123456789',
    fetchImpl: mockFetch,
  });
  await new Promise((resolve) => intApp.server.listen(0, '127.0.0.1', resolve));
  const iUrl = `http://127.0.0.1:${intApp.server.address().port}`;
  const iSse = collectSseEvents(`${iUrl}/api/events/stream?channel=obs`);
  try {
    await iSse.ready;

    // CORS preflight
    const preflight = await fetch(`${iUrl}/api/feeds`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://frontend.example.com' },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://frontend.example.com');
    assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');

    // Wrong API key -> 401
    const badKey = await fetch(`${iUrl}/api/integrations/pet`, {
      method: 'POST',
      headers: { 'X-API-Key': 'wrong' },
    });
    assert.equal(badKey.status, 401);

    // Valid feed integration call triggers SSE + Firebase RTDB mirror + signed webhook
    const feedRes = await fetch(`${iUrl}/api/integrations/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': 'ext-key-12345' },
      body: JSON.stringify({ food: '胡蘿蔔', nickname: 'Bot', message: '外部測試' }),
    });
    assert.equal(feedRes.status, 200);
    await waitForEvent(iSse.events, 'feed');

    const petRes = await fetch(`${iUrl}/api/integrations/pet`, {
      method: 'POST',
      headers: { 'X-API-Key': 'ext-key-12345' },
    });
    assert.equal(petRes.status, 200);
    await waitForEvent(iSse.events, 'pet');

    // Wait briefly for fire-and-forget mock fetch calls
    await new Promise((r) => setTimeout(r, 30));

    const fbFeedCall = outboundCalls.find((c) => c.url.includes('/feedEvents/server.json?auth=dummy-token'));
    const fbPetCall = outboundCalls.find((c) => c.url.includes('/petEvents/server.json?auth=dummy-token'));
    const hookCall = outboundCalls.find((c) => c.url === 'https://hook.example.com/events');
    assert.ok(fbFeedCall, 'Expected Firebase RTDB mirror POST for feedEvents');
    assert.ok(fbPetCall, 'Expected Firebase RTDB mirror PUT for petEvents');
    assert.ok(hookCall && String(hookCall.headers['X-Avia-Signature'] || '').startsWith('sha256='), 'Expected signed webhook');

    console.log('PASS 13: Integration API key, CORS preflight, Firebase RTDB mirror, and signed webhook');
  } finally {
    iSse.close();
    await intApp.close();
  }
}

// 14. Affection system test (favorite food, daily caps, streak, level-up SSE, no decay)
{
  let affNow = Date.parse('2027-01-01T17:00:00+08:00');
  const aApp = createApp({
    configOverrides: { DB_PATH: ':memory:', HOST: '127.0.0.1', PORT: 0 },
    secret: 'test-secret-key-for-affection-01234567890',
    nowFn: () => affNow,
  });
  await new Promise((resolve) => aApp.server.listen(0, '127.0.0.1', resolve));
  const aUrl = `http://127.0.0.1:${aApp.server.address().port}`;
  const aObsSse = collectSseEvents(`${aUrl}/api/events/stream?channel=obs`);
  const aPubSse = collectSseEvents(`${aUrl}/api/events/stream?channel=public`);

  try {
    await Promise.all([aObsSse.ready, aPubSse.ready]);

    const reg = await fetch(`${aUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'bond_user', nickname: '羈絆測試員', password: 'password1' }),
    });
    assert.equal(reg.status, 201);
    const cookie = `avia_user_sid=${extractCookieValue(reg, 'avia_user_sid').value}`;

    const qInit = await (await fetch(`${aUrl}/api/quota`, { headers: { Cookie: cookie } })).json();
    assert.ok(qInit.favoriteFoodId);
    assert.equal(qInit.affection.level, 1);
    assert.equal(qInit.affection.totalPoints, 0);

    // Day 1: first feed with favorite food + message => 20 + 8 + 4 + 2 = 34 pts
    const f1 = await (
      await fetch(`${aUrl}/api/feeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ food: qInit.favoriteFoodId, message: '今天也吃飽！' }),
      })
    ).json();
    assert.equal(f1.affection.gainedPoints, 34);
    assert.equal(f1.affection.isFavoriteFood, true);
    assert.equal(f1.affection.status.streakDays, 1);
    assert.equal(f1.event.levelTitle, '初來乍到');
    await waitForEvent(aPubSse.events, 'leaderboard');

    // Day 1: 2nd feed (fav + message => 8 + 4 + 2 = 14, total 48)
    affNow += 181000;
    const f2 = await (
      await fetch(`${aUrl}/api/feeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ food: qInit.favoriteFoodId, message: '再吃一口' }),
      })
    ).json();
    assert.equal(f2.affection.gainedPoints, 14);
    assert.equal(f2.affection.status.dailyPoints, 48);

    // Day 1: 12 pets => capped by pet daily cap (10 pts => total 58)
    for (let i = 0; i < 12; i += 1) {
      const pRes = await (
        await fetch(`${aUrl}/api/pets`, { method: 'POST', headers: { Cookie: cookie } })
      ).json();
      if (i < 10) assert.equal(pRes.affection.gainedPoints, 1);
      else assert.equal(pRes.affection.gainedPoints, 0);
      affNow += 11000;
    }

    // Day 1: 3rd feed capped by daily total cap 60 => only +2 pts
    affNow += 181000;
    const f3 = await (
      await fetch(`${aUrl}/api/feeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ food: qInit.favoriteFoodId, message: '滿分測試' }),
      })
    ).json();
    assert.equal(f3.affection.gainedPoints, 2);
    assert.equal(f3.affection.status.dailyPoints, 60);
    assert.equal(f3.affection.status.totalPoints, 60);
    assert.equal(f3.affection.dailyCapReached, true);

    // Day 2: consecutive streak = 2 (+3 bonus), seed to 140 first to test Lv.1 -> Lv.2 level_up SSE
    aApp.db.prepare('UPDATE user_affection SET total_points = 140, level = 1').run();
    affNow = Date.parse('2027-01-02T17:00:00+08:00');
    const qDay2 = await (await fetch(`${aUrl}/api/quota`, { headers: { Cookie: cookie } })).json();
    const d2Feed = await (
      await fetch(`${aUrl}/api/feeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ food: qDay2.favoriteFoodId }),
      })
    ).json();
    // 20 (first) + 8 (base) + 4 (fav) + 3 (streak 2) = 35
    assert.equal(d2Feed.affection.gainedPoints, 35);
    assert.equal(d2Feed.affection.status.streakDays, 2);
    assert.equal(d2Feed.affection.leveledUp, true);
    assert.equal(d2Feed.affection.status.level, 2);
    assert.equal(d2Feed.affection.status.title, '眼熟小夥伴');
    await waitForEvent(aObsSse.events, 'level_up');

    // Skip Day 3 -> Day 4: streak resets to 1, totalPoints NEVER decreases
    const pointsBeforeGap = d2Feed.affection.status.totalPoints;
    affNow = Date.parse('2027-01-04T17:00:00+08:00');
    const d4Feed = await (
      await fetch(`${aUrl}/api/feeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ food: '日常飼料' }),
      })
    ).json();
    assert.equal(d4Feed.affection.status.streakDays, 1);
    assert.ok(d4Feed.affection.status.totalPoints > pointsBeforeGap);

    // Leaderboard & recent feeds include level title
    const lb = await (await fetch(`${aUrl}/api/affection/leaderboard`)).json();
    assert.equal(lb.entries.length, 1);
    assert.equal(lb.entries[0].nickname, '羈絆測試員');
    assert.equal(lb.entries[0].level, 2);
    assert.equal(lb.entries[0].title, '眼熟小夥伴');

    const recent = await (await fetch(`${aUrl}/api/feeds`)).json();
    assert.equal(recent.entries[0].levelTitle, '眼熟小夥伴');

    console.log('PASS 14: Affection favorite food, daily caps (10 pet / 60 total), streak, no decay, level_up SSE, and leaderboard');
  } finally {
    aObsSse.close();
    aPubSse.close();
    await aApp.close();
  }
}

// 15. Interactive stroking gesture test (embed-petting.js)
{
  const listeners = {};
  const posted = [];
  let happyCalls = 0;
  let rubbingCalls = 0;
  let fakeNow = 0;
  const parentWin = { postMessage: (msg) => posted.push(msg) };
  globalThis.window = {
    location: { origin: 'http://localhost:5000' },
    parent: parentWin,
  };
  globalThis.performance = { now: () => fakeNow };
  globalThis.document = undefined;

  const stageEl = {
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    setPointerCapture: () => {},
  };
  const petEl = {
    getBoundingClientRect: () => ({ left: 100, right: 260, top: 40, bottom: 200 }),
  };
  const animator = {
    triggerHappy: () => { happyCalls += 1; },
    notifyRubbing: () => { rubbingCalls += 1; },
  };

  const { initEmbedPetting } = await import('../public/obs/js/embed-petting.js');
  const gesture = initEmbedPetting({ stageEl, petEl, animator });
  try {
    // Single tap must NOT complete a pet; should emit tap hint instead
    listeners.pointerdown({ pointerType: 'touch', pointerId: 1, clientX: 150, clientY: 120 });
    listeners.pointerup({ pointerType: 'touch', pointerId: 1, clientX: 152, clientY: 120 });
    assert.equal(happyCalls, 0);
    assert.ok(posted.some((m) => m.type === 'AVIA_PET_TAP_HINT'));
    assert.equal(posted.some((m) => m.type === 'AVIA_PET_COMPLETE'), false);

    // Back-and-forth strokes across pet hitbox complete once
    posted.length = 0;
    fakeNow = 100;
    listeners.pointerdown({ pointerType: 'mouse', button: 0, pointerId: 2, clientX: 120, clientY: 120 });
    for (let i = 0; i < 12; i += 1) {
      const x = i % 2 === 0 ? 160 : 120;
      listeners.pointermove({ pointerType: 'mouse', pointerId: 2, clientX: x, clientY: 120 });
      fakeNow += 40;
    }
    listeners.pointerup({ pointerType: 'mouse', pointerId: 2, clientX: 120, clientY: 120 });
    assert.equal(happyCalls, 1);
    assert.ok(rubbingCalls > 0);
    assert.ok(posted.some((m) => m.type === 'AVIA_PET_COMPLETE'));
    console.log('PASS 15: Interactive stroking gesture requires back-and-forth rubbing');
  } finally {
    gesture.destroy();
    delete globalThis.window;
    delete globalThis.document;
  }
}

// 16. PWA assets, Web Push (VAPID + RFC 8291), throttled aggregated reminders, DND & two-way feedback
{
  let pushNow = Date.parse('2027-01-01T17:30:00+08:00');
  const pushCalls = [];
  let pushStatusCode = 201;
  const mockPushFetch = async (url, init = {}) => {
    pushCalls.push({ url: String(url), headers: init.headers || {}, body: init.body });
    return { ok: pushStatusCode >= 200 && pushStatusCode < 300, status: pushStatusCode };
  };

  const wApp = createApp({
    configOverrides: { DB_PATH: ':memory:', HOST: '127.0.0.1', PORT: 0 },
    secret: 'test-secret-key-for-web-push-012345678901',
    nowFn: () => pushNow,
    fetchImpl: mockPushFetch,
    enableScheduler: false,
  });
  await new Promise((resolve) => wApp.server.listen(0, '127.0.0.1', resolve));
  const wUrl = `http://127.0.0.1:${wApp.server.address().port}`;
  const wDeskSse = collectSseEvents(`${wUrl}/api/events/stream?channel=desktop`);
  const wPubSse = collectSseEvents(`${wUrl}/api/events/stream?channel=public`);
  const wObsSse = collectSseEvents(`${wUrl}/api/events/stream?channel=obs`);

  try {
    await Promise.all([wDeskSse.ready, wPubSse.ready, wObsSse.ready]);

    // Static PWA routes
    for (const r of ['/manifest.webmanifest', '/sw.js', '/avia/']) {
      const res = await fetch(`${wUrl}${r}`);
      assert.equal(res.status, 200, `Expected 200 for ${r}`);
    }

    // Valid VAPID public key (uncompressed P-256 = 65 bytes starting with 0x04)
    const { publicKey } = await (await fetch(`${wUrl}/api/push/vapid-public-key`)).json();
    const pubKeyBuf = Buffer.from(publicKey, 'base64url');
    assert.equal(pubKeyBuf.length, 65);
    assert.equal(pubKeyBuf[0], 0x04);

    // Direct RFC 8291 encryption check
    const uaEcdh = crypto.createECDH('prime256v1');
    uaEcdh.generateKeys();
    const p256dh = uaEcdh.getPublicKey().toString('base64url');
    const auth = crypto.randomBytes(16).toString('base64url');
    const encrypted = encryptWebPushPayload({
      payloadText: JSON.stringify({ title: 'Test', body: 'Hello' }),
      p256dhBase64Url: p256dh,
      authBase64Url: auth,
    });
    assert.ok(encrypted.length > 86 + 16);
    assert.equal(encrypted.readUInt32BE(16), 4096);
    assert.equal(encrypted.readUInt8(20), 65);

    // Register owner user, grant admin role manually, login + settings + push subscription
    const ownerReg = await fetch(`${wUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'avia_owner', nickname: 'Avia主播', password: 'avia-password-123' }),
    });
    assert.equal(ownerReg.status, 201);
    setUserAdminRole(wApp.db, { username: 'avia_owner', isAdmin: true });
    const adminLogin = await fetch(`${wUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'avia_owner', password: 'avia-password-123' }),
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = `avia_user_sid=${extractCookieValue(adminLogin, 'avia_user_sid').value}`;

    const setPrefs = await (
      await fetch(`${wUrl}/api/admin/reminder-settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ dndEnabled: false, reminderIntervalMs: 900000 }),
      })
    ).json();
    assert.equal(setPrefs.preferences.reminderIntervalMs, 900000);
    await waitForEvent(wDeskSse.events, 'owner_preferences');

    const subRes = await (
      await fetch(`${wUrl}/api/admin/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({
          subscription: { endpoint: 'https://push.example.com/sub/1', keys: { p256dh, auth } },
          deviceLabel: 'Test Phone',
        }),
      })
    ).json();
    assert.equal(subRes.subscriptionCount, 1);

    // Feed triggers aggregated meal_reminder on desktop SSE + single Web Push
    const reg = await fetch(`${wUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'push_fan', nickname: '推播小幫手', password: 'password1' }),
    });
    const fanCookie = `avia_user_sid=${extractCookieValue(reg, 'avia_user_sid').value}`;
    const feedRes = await fetch(`${wUrl}/api/feeds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: fanCookie },
      body: JSON.stringify({ food: '胡蘿蔔', message: '記得吃晚餐！' }),
    });
    assert.equal(feedRes.status, 201);

    const reminderEv = await waitForEvent(wDeskSse.events, 'meal_reminder');
    assert.equal(reminderEv.data.mealId, 'dinner');
    assert.equal(reminderEv.data.feedCount, 1);
    assert.equal(reminderEv.data.userCount, 1);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(pushCalls.length, 1);
    assert.equal(pushCalls[0].headers['Content-Encoding'], 'aes128gcm');
    assert.match(pushCalls[0].headers.Authorization, /^vapid t=/);

    // Immediate re-evaluation is throttled (no duplicate push)
    const throttled = await wApp.reminderScheduler.evaluateAndNotify();
    assert.equal(throttled.notified, false);
    assert.equal(throttled.reason, 'throttled');
    assert.equal(pushCalls.length, 1);

    // Two-way meal confirmation with note broadcasts to public, obs, and desktop
    const confirmRes = await (
      await fetch(`${wUrl}/api/admin/confirmations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ mealId: 'dinner', note: '我去吃晚餐囉！' }),
      })
    ).json();
    assert.equal(confirmRes.latestFeedback.note, '我去吃晚餐囉！');
    for (const sse of [wPubSse, wObsSse, wDeskSse]) {
      const ev = await waitForEvent(sse.events, 'meal_confirmed');
      assert.equal(ev.data.latestFeedback.note, '我去吃晚餐囉！');
    }

    const today = await (await fetch(`${wUrl}/api/confirmations/today`)).json();
    assert.equal(today.latestFeedback.mealId, 'dinner');
    assert.equal(today.latestFeedback.note, '我去吃晚餐囉！');

    // No more pushes after confirmation even after throttle window passes
    pushNow += 3600000;
    const afterConfirm = await wApp.reminderScheduler.evaluateAndNotify();
    assert.equal(afterConfirm.notified, false);
    assert.equal(afterConfirm.reason, 'already_confirmed');

    // Expired subscription (410) is auto-removed during test push
    pushStatusCode = 410;
    const testRes = await (
      await fetch(`${wUrl}/api/admin/push/test`, {
        method: 'POST',
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.equal(testRes.result.removed, 1);
    assert.equal(testRes.result.desktopNotified, 1);
    await waitForEvent(wObsSse.events, 'meal_reminder');
    const afterClean = await (
      await fetch(`${wUrl}/api/admin/reminder-settings`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.equal(afterClean.subscriptionCount, 0);

    console.log('PASS 16: PWA assets, VAPID/RFC 8291 Web Push, throttled aggregated reminder, and two-way feedback');
  } finally {
    wDeskSse.close();
    wPubSse.close();
    wObsSse.close();
    await wApp.close();
  }
}

// 17. PREVIEW_MODE off-hours meal_reminder broadcasts to desktop SSE channel
{
  const offHoursNow = Date.parse('2027-01-02T00:49:00+08:00');
  const prApp = createApp({
    configOverrides: { DB_PATH: ':memory:', HOST: '127.0.0.1', PORT: 0, PREVIEW_MODE: true },
    secret: 'test-secret-key-for-preview-reminder-01234',
    nowFn: () => offHoursNow,
    enableScheduler: false,
  });
  await new Promise((resolve) => prApp.server.listen(0, '127.0.0.1', resolve));
  const prUrl = `http://127.0.0.1:${prApp.server.address().port}`;
  const prDeskSse = collectSseEvents(`${prUrl}/api/events/stream?channel=desktop`);
  try {
    await prDeskSse.ready;
    await fetch(`${prUrl}/api/preview/anytime`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    });
    const reg = await fetch(`${prUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'night_fan', nickname: '夜貓飼養員', password: 'password1' }),
    });
    const cookie = `avia_user_sid=${extractCookieValue(reg, 'avia_user_sid').value}`;
    const feedRes = await fetch(`${prUrl}/api/feeds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ food: '小點心', message: '宵夜測試提醒！' }),
    });
    assert.equal(feedRes.status, 201);
    const ev = await waitForEvent(prDeskSse.events, 'meal_reminder');
    assert.equal(ev.data.mealId, 'dinner');
    assert.equal(ev.data.feedCount, 1);
    console.log('PASS 17: PREVIEW_MODE off-hours feed triggers meal_reminder on desktop SSE channel');
  } finally {
    prDeskSse.close();
    await prApp.close();
  }
}

// 18. iOS-safe VAPID subject, Viewer Web Push, Admin standalone broadcast, and all-users affection dashboard
{
  const pushCalls = [];
  const mockFetch = async (url, init = {}) => {
    pushCalls.push({ url: String(url), headers: init.headers || {} });
    return { ok: true, status: 201, text: async () => '' };
  };

  const bApp = createApp({
    configOverrides: { DB_PATH: ':memory:', HOST: '127.0.0.1', PORT: 0 },
    secret: 'test-secret-key-for-broadcast-0123456789',
    nowFn: () => Date.parse('2027-01-02T12:15:00+08:00'),
    fetchImpl: mockFetch,
    enableScheduler: false,
  });
  assert.equal(bApp.vapid.subject.endsWith('.local'), false, 'VAPID subject must not use .local for Apple APNs');

  await new Promise((resolve) => bApp.server.listen(0, '127.0.0.1', resolve));
  const bUrl = `http://127.0.0.1:${bApp.server.address().port}`;
  const bPubSse = collectSseEvents(`${bUrl}/api/events/stream?channel=public`);
  const bObsSse = collectSseEvents(`${bUrl}/api/events/stream?channel=obs`);
  const bDeskSse = collectSseEvents(`${bUrl}/api/events/stream?channel=desktop`);

  try {
    await Promise.all([bPubSse.ready, bObsSse.ready, bDeskSse.ready]);

    // Register admin + active feeder + 0-point viewer
    const adminReg = await fetch(`${bUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'b_admin', nickname: 'Avia主播', password: 'password1' }),
    });
    assert.equal(adminReg.status, 201);
    setUserAdminRole(bApp.db, { username: 'b_admin', isAdmin: true });
    const adminCookie = `avia_user_sid=${extractCookieValue(adminReg, 'avia_user_sid').value}`;

    const fanReg = await fetch(`${bUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'b_fan', nickname: '一號粉絲', password: 'password1' }),
    });
    const fanCookie = `avia_user_sid=${extractCookieValue(fanReg, 'avia_user_sid').value}`;
    await fetch(`${bUrl}/api/feeds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: fanCookie },
      body: JSON.stringify({ food: '胡蘿蔔', message: '午餐加油' }),
    });

    await fetch(`${bUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'b_zero', nickname: '潛水觀眾', password: 'password1' }),
    });

    // Subscribe one admin endpoint and one viewer endpoint
    const makeKeys = () => {
      const e = crypto.createECDH('prime256v1');
      e.generateKeys();
      return { p256dh: e.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
    };
    await fetch(`${bUrl}/api/admin/push/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ subscription: { endpoint: 'https://push.example.com/admin-1', keys: makeKeys() } }),
    });
    const viewerSubRes = await fetch(`${bUrl}/api/push/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: fanCookie },
      body: JSON.stringify({ subscription: { endpoint: 'https://push.example.com/viewer-1', keys: makeKeys() } }),
    });
    assert.equal(viewerSubRes.status, 201);

    // Admin broadcast reaches public/obs/desktop SSE + viewer push ONLY (not admin push)
    const bRes = await (
      await fetch(`${bUrl}/api/admin/broadcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ message: '今天晚上八點開台喔！' }),
      })
    ).json();
    assert.equal(bRes.ok, true);
    assert.equal(bRes.broadcast.message, '今天晚上八點開台喔！');
    assert.equal(bRes.pushResult.total, 1);
    assert.equal(bRes.pushResult.sent, 1);
    assert.equal(pushCalls.length, 1);
    assert.equal(pushCalls[0].url, 'https://push.example.com/viewer-1');

    for (const sse of [bPubSse, bObsSse, bDeskSse]) {
      const ev = await waitForEvent(sse.events, 'admin_broadcast');
      assert.equal(ev.data.message, '今天晚上八點開台喔！');
    }

    const today = await (await fetch(`${bUrl}/api/confirmations/today`)).json();
    assert.equal(today.latestBroadcast.message, '今天晚上八點開台喔！');

    // Meal confirmation also sends Web Push to viewer subscriptions
    await fetch(`${bUrl}/api/admin/confirmations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ mealId: 'lunch', note: '開動啦！' }),
    });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(pushCalls.length, 2);
    assert.equal(pushCalls[1].url, 'https://push.example.com/viewer-1');

    // While lunch is confirmed, feeding must NOT push admin reminders or feed notifications
    const fAfterConfirm = await fetch(`${bUrl}/api/feeds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: fanCookie },
      body: JSON.stringify({ food: '胡蘿蔔', message: '飯後點心' }),
    });
    // fan already fed once at 12:15 (same timestamp -> cooldown unless we call notifyFeed directly)
    assert.equal(fAfterConfirm.status, 429);
    const suppressedAfterConfirm = await bApp.reminderScheduler.notifyFeed({
      meal: 'lunch',
      nickname: '一號粉絲',
      food: '胡蘿蔔',
      message: '飯後點心',
    });
    assert.equal(suppressedAfterConfirm.notified, false);
    assert.equal(suppressedAfterConfirm.reason, 'already_confirmed');
    assert.equal(pushCalls.length, 2);

    // Reset confirmations clears today's confirmations and reminder logs, allowing pushes again
    const resetRes = await (
      await fetch(`${bUrl}/api/admin/confirmations/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({}),
      })
    ).json();
    assert.equal(resetRes.ok, true);
    assert.deepEqual(resetRes.confirmations, {});
    assert.equal(resetRes.latestFeedback, null);

    const feedPushRes = await bApp.reminderScheduler.notifyFeed({
      meal: 'lunch',
      nickname: '一號粉絲',
      food: '胡蘿蔔',
      message: '重設後提醒',
    });
    assert.equal(feedPushRes.notified, true);
    assert.equal(pushCalls.length, 3);
    assert.equal(pushCalls[2].url, 'https://push.example.com/admin-1');

    // Disabling notifyOnFeed suppresses admin feed push
    await fetch(`${bUrl}/api/admin/reminder-settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ notifyOnFeed: false }),
    });
    const feedPushOff = await bApp.reminderScheduler.notifyFeed({
      meal: 'lunch',
      nickname: '一號粉絲',
      food: '胡蘿蔔',
      message: '這則不該推播',
    });
    assert.equal(feedPushOff.notified, false);
    assert.equal(feedPushOff.reason, 'disabled');
    assert.equal(pushCalls.length, 3);

    // GET /api/admin/affection blocks unauth/non-admin, returns leaderboard + ALL users incl. 0-pt
    assert.equal((await fetch(`${bUrl}/api/admin/affection`)).status, 401);
    assert.equal((await fetch(`${bUrl}/api/admin/affection`, { headers: { Cookie: fanCookie } })).status, 403);
    const affRes = await (
      await fetch(`${bUrl}/api/admin/affection`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.equal(affRes.leaderboard.length, 1);
    assert.equal(affRes.leaderboard[0].nickname, '一號粉絲');
    assert.equal(affRes.users.length, 3);
    assert.equal(affRes.users[0].nickname, '一號粉絲');
    assert.ok(affRes.users[0].totalPoints > 0);
    assert.ok(affRes.users.some((u) => u.username === 'b_zero' && u.totalPoints === 0));

    // 20-char feed message limit enforced server-side (21 chars -> 400, 20 chars -> 201)
    const tooLongRes = await fetch(`${bUrl}/api/feeds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: fanCookie },
      body: JSON.stringify({ food: '胡蘿蔔', message: '一二三四五六七八九十一二三四五六七八九十一' }),
    });
    assert.equal(tooLongRes.status, 400);
    assert.equal((await tooLongRes.json()).code, 'MESSAGE_TOO_LONG');

    const exact20App = createApp({
      configOverrides: { DB_PATH: ':memory:', HOST: '127.0.0.1', PORT: 0 },
      secret: 'test-secret-key-for-msg-len-01234567890',
      nowFn: () => Date.parse('2027-01-02T12:15:00+08:00'),
      enableScheduler: false,
    });
    await new Promise((resolve) => exact20App.server.listen(0, '127.0.0.1', resolve));
    const eUrl = `http://127.0.0.1:${exact20App.server.address().port}`;
    try {
      const eReg = await fetch(`${eUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'exact_fan', nickname: '剛好二十', password: 'password1' }),
      });
      const eCookie = `avia_user_sid=${extractCookieValue(eReg, 'avia_user_sid').value}`;
      const ok20Res = await fetch(`${eUrl}/api/feeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: eCookie },
        body: JSON.stringify({ food: '小點心', message: '一二三四五六七八九十一二三四五六七八九十' }),
      });
      assert.equal(ok20Res.status, 201);
    } finally {
      await exact20App.close();
    }

    // Admin feeding history API blocks unauth/non-admin, supports search & onlyWithMessage
    assert.equal((await fetch(`${bUrl}/api/admin/feeds`)).status, 401);
    assert.equal((await fetch(`${bUrl}/api/admin/feeds`, { headers: { Cookie: fanCookie } })).status, 403);
    const histAll = await (
      await fetch(`${bUrl}/api/admin/feeds?onlyWithMessage=1&q=午餐`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.equal(histAll.total, 1);
    assert.equal(histAll.entries[0].username, 'b_fan');
    assert.equal(histAll.entries[0].nickname, '一號粉絲');
    assert.equal(histAll.entries[0].message, '午餐加油');
    assert.equal(histAll.entries[0].food, '胡蘿蔔');
    assert.equal(histAll.entries[0].mealLabel, '午餐');

    console.log('PASS 18: iOS-safe VAPID subject, viewer Web Push, broadcast, affection API, 20-char limit, and admin feed history');
  } finally {
    bPubSse.close();
    bObsSse.close();
    bDeskSse.close();
    await bApp.close();
  }
}

// 19. Admin ban (1-3 days) with -100 affection penalty (negative scores allowed) and unban
{
  let banNow = Date.parse('2027-01-02T12:15:00+08:00');
  const mApp = createApp({
    configOverrides: { DB_PATH: ':memory:', HOST: '127.0.0.1', PORT: 0 },
    secret: 'test-secret-key-for-moderation-0123456789',
    nowFn: () => banNow,
    enableScheduler: false,
  });
  await new Promise((resolve) => mApp.server.listen(0, '127.0.0.1', resolve));
  const mUrl = `http://127.0.0.1:${mApp.server.address().port}`;
  try {
    const adminReg = await fetch(`${mUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'mod_admin', nickname: '管理員', password: 'password1' }),
    });
    setUserAdminRole(mApp.db, { username: 'mod_admin', isAdmin: true });
    const adminCookie = `avia_user_sid=${extractCookieValue(adminReg, 'avia_user_sid').value}`;

    const trollReg = await fetch(`${mUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'troll_user', nickname: '搗蛋觀眾', password: 'password1' }),
    });
    const trollUser = (await trollReg.json()).user;
    const trollCookie = `avia_user_sid=${extractCookieValue(trollReg, 'avia_user_sid').value}`;

    // Invalid days (0, 4) rejected with 400
    for (const badDays of [0, 4]) {
      const badRes = await fetch(`${mUrl}/api/admin/users/ban`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ userId: trollUser.id, days: badDays }),
      });
      assert.equal(badRes.status, 400);
      assert.equal((await badRes.json()).code, 'INVALID_BAN_DAYS');
    }

    // Cannot ban admin account
    const banAdminRes = await fetch(`${mUrl}/api/admin/users/ban`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ username: 'mod_admin', days: 1 }),
    });
    assert.equal(banAdminRes.status, 400);
    assert.equal((await banAdminRes.json()).code, 'CANNOT_BAN_ADMIN');

    // Ban 0-point user for 2 days (strike 1/3) -> -100 totalPoints
    const banRes = await (
      await fetch(`${mUrl}/api/admin/users/ban`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ userId: trollUser.id, days: 2, reason: '惡意亂提醒' }),
      })
    ).json();
    assert.equal(banRes.ok, true);
    assert.equal(banRes.result.totalPoints, -100);
    assert.equal(banRes.result.level, 1);
    assert.equal(banRes.result.banCount, 1);
    assert.equal(banRes.result.isPermanentlyBanned, false);
    assert.equal(banRes.result.bannedUntil, banNow + 2 * 24 * 60 * 60 * 1000);

    // Banned user blocked from feeding and petting; quota shows ban reason & non-max-level regression check
    const qBan = await (await fetch(`${mUrl}/api/quota`, { headers: { Cookie: trollCookie } })).json();
    assert.equal(qBan.affection.totalPoints, -100);
    assert.equal(qBan.affection.level, 1);
    assert.equal(qBan.affection.isMaxLevel, false);
    assert.equal(qBan.affection.progressPercent, 0);
    assert.equal(qBan.affection.nextLevelPoints, 150);
    assert.equal(qBan.ban.reason, '惡意亂提醒');
    assert.equal(qBan.ban.banCount, 1);

    // Appears in GET /api/admin/bans
    const banList1 = await (
      await fetch(`${mUrl}/api/admin/bans`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.equal(banList1.total, 1);
    assert.equal(banList1.entries[0].username, 'troll_user');
    assert.equal(banList1.entries[0].banReason, '惡意亂提醒');
    assert.equal(banList1.entries[0].banCount, 1);
    assert.equal(banList1.entries[0].isPermanentlyBanned, false);

    const bannedFeed = await fetch(`${mUrl}/api/feeds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: trollCookie },
      body: JSON.stringify({ food: '胡蘿蔔', message: '測試' }),
    });
    assert.equal(bannedFeed.status, 403);
    const bannedFeedJson = await bannedFeed.json();
    assert.equal(bannedFeedJson.code, 'USER_BANNED');
    assert.equal(bannedFeedJson.banReason, '惡意亂提醒');
    assert.equal(bannedFeedJson.banCount, 1);

    const bannedPet = await fetch(`${mUrl}/api/pets`, {
      method: 'POST',
      headers: { Cookie: trollCookie },
    });
    assert.equal(bannedPet.status, 403);
    assert.equal((await bannedPet.json()).code, 'USER_BANNED');

    // Negative user excluded from public leaderboard, visible in admin affection list
    const lb = await (await fetch(`${mUrl}/api/affection/leaderboard`)).json();
    assert.equal(lb.entries.length, 0);
    const adminAff = await (
      await fetch(`${mUrl}/api/admin/affection`, { headers: { Cookie: adminCookie } })
    ).json();
    const trollRow = adminAff.users.find((u) => u.username === 'troll_user');
    assert.equal(trollRow.totalPoints, -100);
    assert.equal(trollRow.isBanned, true);
    assert.equal(trollRow.banCount, 1);

    // Unban removes from ban list, preserves strike 1/3, and restores feeding from -100
    const unbanRes = await (
      await fetch(`${mUrl}/api/admin/users/unban`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ userId: trollUser.id }),
      })
    ).json();
    assert.equal(unbanRes.ok, true);
    assert.equal(unbanRes.user.banCount, 1);

    const banListAfterTempUnban = await (
      await fetch(`${mUrl}/api/admin/bans`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.equal(banListAfterTempUnban.total, 0);

    const afterFeed = await (
      await fetch(`${mUrl}/api/feeds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: trollCookie },
        body: JSON.stringify({ food: '日常飼料' }),
      })
    ).json();
    const pointsAfterTempUnban = afterFeed.affection.status.totalPoints;
    assert.equal(pointsAfterTempUnban, -100 + afterFeed.affection.gainedPoints);
    assert.ok(pointsAfterTempUnban < 0);

    // Strike 2/3
    const ban2Res = await (
      await fetch(`${mUrl}/api/admin/users/ban`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ userId: trollUser.id, days: 1, reason: '第二次亂提醒' }),
      })
    ).json();
    assert.equal(ban2Res.result.banCount, 2);
    assert.equal(ban2Res.result.isPermanentlyBanned, false);
    assert.equal(ban2Res.result.totalPoints, pointsAfterTempUnban - 100);

    // Strike 3/3 -> Permanent ban, revokes session, blocks login with exact message
    const ban3Res = await (
      await fetch(`${mUrl}/api/admin/users/ban`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ userId: trollUser.id, days: 1, reason: '第三次惡意洗版' }),
      })
    ).json();
    assert.equal(ban3Res.result.banCount, 3);
    assert.equal(ban3Res.result.isPermanentlyBanned, true);
    assert.equal(ban3Res.result.totalPoints, pointsAfterTempUnban - 200);

    const meAfterPermBan = await (
      await fetch(`${mUrl}/api/auth/me`, { headers: { Cookie: trollCookie } })
    ).json();
    assert.equal(meAfterPermBan.authenticated, false);

    const loginAfterPermBan = await fetch(`${mUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'troll_user', password: 'password1' }),
    });
    assert.equal(loginAfterPermBan.status, 403);
    const permLoginJson = await loginAfterPermBan.json();
    assert.equal(permLoginJson.code, 'ACCOUNT_PERMANENTLY_BANNED');
    assert.equal(permLoginJson.error, '因為你多次違反規定，所以我們決定封禁你');
    assert.equal(permLoginJson.banReason, '第三次惡意洗版');

    // Permanently banned user appears in GET /api/admin/bans
    const banListPerm = await (
      await fetch(`${mUrl}/api/admin/bans`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.equal(banListPerm.total, 1);
    assert.equal(banListPerm.entries[0].isPermanentlyBanned, true);
    assert.equal(banListPerm.entries[0].banCount, 3);

    // Removing permanently banned user resets banCount to 0 and allows login again
    const unbanPermRes = await (
      await fetch(`${mUrl}/api/admin/users/unban`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ userId: trollUser.id }),
      })
    ).json();
    assert.equal(unbanPermRes.ok, true);
    assert.equal(unbanPermRes.user.banCount, 0);
    assert.equal(unbanPermRes.user.isPermanentlyBanned, false);

    const banListFinal = await (
      await fetch(`${mUrl}/api/admin/bans`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.equal(banListFinal.total, 0);

    const relogin = await fetch(`${mUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'troll_user', password: 'password1' }),
    });
    assert.equal(relogin.status, 200);

    console.log('PASS 19: Negative affection level fix, ban reason, ban list, 3-strike permanent ban, and unban');
  } finally {
    await mApp.close();
  }
}

console.log('\nALL SMOKE TESTS PASSED!');
