import http from 'node:http';
import { createAppConfig } from './config/app.config.js';
import { getOrCreateAppSecret } from './config/env.js';
import { createDatabase } from './db/connection.js';
import { initSchema } from './db/schema.js';
import { createRouter } from './http/router.js';
import { createIntegrationDispatcher } from './integrations/dispatcher.js';
import { getOrCreateVapidKeys } from './push/vapid.js';
import { createEventBus } from './realtime/event-bus.js';
import { findAdminByEmail, upsertAdmin } from './repositories/admin.repo.js';
import { createAdminRoutes } from './routes/admin.routes.js';
import { createAffectionRoutes } from './routes/affection.routes.js';
import { createConfirmationRoutes } from './routes/confirmation.routes.js';
import { createEventsRoutes } from './routes/events.routes.js';
import { createFeedRoutes } from './routes/feed.routes.js';
import { createHealthRoutes } from './routes/health.routes.js';
import { createIntegrationRoutes } from './routes/integration.routes.js';
import { createPetRoutes } from './routes/pet.routes.js';
import { createPreviewRoutes } from './routes/preview.routes.js';
import { createUserAuthRoutes } from './routes/user-auth.routes.js';
import { createReminderScheduler } from './services/reminder-scheduler.js';

export function createApp({
  configOverrides = {},
  secret: providedSecret,
  nowFn = () => Date.now(),
  fetchImpl = fetch,
  enableScheduler = true,
} = {}) {
  const config = createAppConfig(configOverrides);
  const secret = providedSecret || getOrCreateAppSecret(config.SECRET_FILE);
  const vapid = getOrCreateVapidKeys({
    vapidFilePath: config.DB_PATH === ':memory:' ? null : config.VAPID_FILE,
    envPublicKey: config.VAPID_PUBLIC_KEY,
    envPrivateKey: config.VAPID_PRIVATE_KEY,
    subject: config.VAPID_SUBJECT,
  });

  const db = createDatabase(config.DB_PATH);
  initSchema(db);

  // Optional auto-seed admin account from environment variables
  const envAdminEmail = process.env.ADMIN_EMAIL?.trim();
  const envAdminPassword = process.env.ADMIN_PASSWORD;
  if (envAdminEmail && envAdminPassword && !findAdminByEmail(db, envAdminEmail)) {
    upsertAdmin(db, { email: envAdminEmail, password: envAdminPassword, now: nowFn() });
  }

  const eventBus = createEventBus({ heartbeatMs: config.SSE_HEARTBEAT_MS });
  const integrations = createIntegrationDispatcher({ config, fetchImpl });
  const reminderScheduler = createReminderScheduler({
    db,
    eventBus,
    vapid,
    fetchImpl,
    nowFn,
    intervalMs: enableScheduler ? config.REMINDER_SCHEDULER_MS : 0,
  });
  if (enableScheduler) {
    reminderScheduler.start();
  }

  let previewAnytimeFeed = false;
  const isAnytimeFeedEnabled = () => Boolean(config.PREVIEW_MODE && previewAnytimeFeed);

  const routeHandlers = {
    ...createHealthRoutes({ nowFn }),
    ...createUserAuthRoutes({ db, config, secret, nowFn }),
    ...createFeedRoutes({
      db,
      config,
      secret,
      eventBus,
      integrations,
      reminderScheduler,
      nowFn,
      isAnytimeFeedEnabled,
    }),
    ...createPetRoutes({ db, config, secret, eventBus, integrations, nowFn }),
    ...createConfirmationRoutes({ db, nowFn }),
    ...createAffectionRoutes({ db }),
    ...createAdminRoutes({ db, config, eventBus, integrations, vapid, reminderScheduler, nowFn }),
    ...createEventsRoutes({ eventBus }),
    ...(config.INTEGRATION_API_KEY
      ? createIntegrationRoutes({ db, config, eventBus, integrations, nowFn })
      : {}),
    ...(config.PREVIEW_MODE
      ? createPreviewRoutes({
          config,
          setAnytimeFeed: (enabled) => {
            previewAnytimeFeed = Boolean(enabled);
          },
          getAnytimeFeed: () => previewAnytimeFeed,
        })
      : {}),
  };

  const router = createRouter({
    publicDir: config.PUBLIC_DIR,
    routeHandlers,
    corsOrigin: config.CORS_ORIGIN,
  });

  const server = http.createServer(router);

  function close() {
    return new Promise((resolve) => {
      reminderScheduler.stop();
      eventBus.closeAll();
      server.close(() => {
        try {
          db.close();
        } catch {
          // Ignore close errors
        }
        resolve();
      });
    });
  }

  return { server, db, config, vapid, eventBus, integrations, reminderScheduler, close };
}
