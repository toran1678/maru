import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Server as SocketIOServer } from "socket.io";
import { loadEnv } from "./config/env.js";
import { createDb } from "./db/index.js";
import { buildApp } from "./app.js";
import { setupSocketServer, type ChatRealtimeHub } from "./lib/socket.js";
import { createPushService } from "./services/push.js";
import { startMediaWorker } from "./workers/media-processor.js";

async function start() {
  const env = loadEnv();

  await mkdir(path.join(env.MEDIA_ROOT, "originals"), { recursive: true });
  await mkdir(path.join(env.MEDIA_ROOT, "thumbnails"), { recursive: true });
  await mkdir(path.join(env.MEDIA_ROOT, "processed"), { recursive: true });
  await mkdir(path.join(env.MEDIA_ROOT, "tmp"), { recursive: true });

  const { db, pool } = createDb(env.DATABASE_URL);

  const serverDir = path.dirname(fileURLToPath(import.meta.url));
  const drizzleCandidates = [
    path.resolve(serverDir, "../drizzle"),
    path.resolve(process.cwd(), "apps/api/drizzle"),
    path.resolve(process.cwd(), "drizzle"),
  ];
  const migrationsFolder = drizzleCandidates.find((p) => existsSync(p));
  if (migrationsFolder) {
    await migrate(db, { migrationsFolder });
  }

  const pushService = createPushService({ env, db });
  const mediaWorker = await startMediaWorker({ env, db, pushService });

  let chatHub: ChatRealtimeHub | null = null;
  const app = await buildApp({
    env,
    db,
    enqueueMedia: mediaWorker.enqueueMedia,
    pushService,
    getChatHub: () => chatHub,
  });

  const io = new SocketIOServer(app.server, {
    cors: {
      origin: env.APP_ORIGIN,
      credentials: true,
    },
  });

  chatHub = setupSocketServer(io, { env, db, logger: app.log });

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, "Shutting down Maru API...");
    io.close();
    await mediaWorker.stop();
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await app.listen({ port: env.API_PORT, host: env.API_HOST });
}

start().catch((err) => {
  console.error("Failed to start Maru API:", err);
  process.exit(1);
});
