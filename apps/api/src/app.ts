import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { sql } from "drizzle-orm";
import type { HealthResponse } from "@maru/shared";
import type { AppEnv } from "./config/env.js";
import type { Database } from "./db/index.js";

export async function buildApp(deps: { env: AppEnv; db: Database }) {
  const { env, db } = deps;

  const app = Fastify({
    logger: {
      level: env.NODE_ENV === "production" ? "info" : "debug",
    },
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  await app.register(cors, {
    origin: env.APP_ORIGIN,
    credentials: true,
  });

  await app.register(cookie, {
    secret: env.COOKIE_SECRET,
  });

  await app.register(rateLimit, {
    max: 120,
    timeWindow: "1 minute",
  });

  app.addHook("onSend", async (_request, reply) => {
    reply.header("X-Robots-Tag", "noindex, nofollow, noarchive");
  });

  app.get<{ Reply: HealthResponse }>("/api/health", async (_request, reply) => {
    let dbStatus: HealthResponse["database"] = "disconnected";
    try {
      await db.execute(sql`SELECT 1`);
      dbStatus = "connected";
    } catch (error) {
      app.log.warn({ err: error }, "Database healthcheck failed");
    }

    const body: HealthResponse = {
      status: dbStatus === "connected" ? "ok" : "degraded",
      service: "maru-api",
      database: dbStatus,
      timestamp: new Date().toISOString(),
    };

    return reply.code(dbStatus === "connected" ? 200 : 503).send(body);
  });

  return app;
}

