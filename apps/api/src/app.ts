import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { sql } from "drizzle-orm";
import { ZodError } from "zod";
import type { HealthResponse } from "@maru/shared";
import type { AppEnv } from "./config/env.js";
import type { Database } from "./db/index.js";
import type { ChatRealtimeHub } from "./lib/socket.js";
import { registerAdminRoutes } from "./routes/admin.js";
import { HttpError, registerAuthRoutes } from "./routes/auth.js";
import { registerChatRoutes } from "./routes/chat.js";
import { registerEventRoutes } from "./routes/events.js";
import { registerMediaRoutes } from "./routes/media.js";
import { registerPostRoutes } from "./routes/posts.js";
import { registerPushRoutes } from "./routes/push.js";
import { createPushService, type PushService } from "./services/push.js";
import type { EnqueueMediaFn } from "./workers/media-processor.js";

export async function buildApp(deps: {
  env: AppEnv;
  db: Database;
  enqueueMedia?: EnqueueMediaFn;
  pushService?: PushService;
  getChatHub?: () => ChatRealtimeHub | null;
}) {
  const { env, db } = deps;
  const pushService = deps.pushService ?? createPushService({ env, db });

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

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      const firstIssue = error.issues[0];
      return reply.code(400).send({
        message: firstIssue?.message ?? "입력값이 올바르지 않습니다.",
        issues: error.issues,
      });
    }

    if (error instanceof HttpError) {
      return reply.code(error.statusCode).send({ message: error.message });
    }

    const pgError = error as { code?: string; constraint?: string };
    if (pgError?.code === "23505") {
      return reply.code(409).send({
        message: "이미 사용 중인 닉네임 또는 중복된 값입니다.",
      });
    }

    const fastifyErr = error as { statusCode?: number; message?: string };
    if (fastifyErr?.statusCode === 429) {
      return reply.code(429).send({
        message: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
      });
    }

    app.log.error({ err: error }, "Unhandled API error");
    return reply.code(fastifyErr?.statusCode ?? 500).send({
      message: "서버 처리 중 오류가 발생했습니다.",
    });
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

  await registerAuthRoutes(app, deps);
  await registerAdminRoutes(app, deps);
  await registerMediaRoutes(app, deps);
  await registerPostRoutes(app, { ...deps, pushService });
  await registerEventRoutes(app, deps);
  await registerPushRoutes(app, { ...deps, pushService });
  await registerChatRoutes(app, {
    ...deps,
    pushService,
    getChatHub: deps.getChatHub,
  });

  return app;
}
