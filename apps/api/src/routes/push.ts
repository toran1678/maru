import { and, count, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { PushSubscriptionSchema, type PushStatusResponse } from "@maru/shared";
import type { AppEnv } from "../config/env.js";
import type { Database } from "../db/index.js";
import { pushSubscriptions } from "../db/schema.js";
import { createAuthGuards } from "../lib/auth-middleware.js";
import type { PushService } from "../services/push.js";

export async function registerPushRoutes(
  app: FastifyInstance,
  deps: { env: AppEnv; db: Database; pushService: PushService }
) {
  const { db, pushService } = deps;
  const { requireAuth } = createAuthGuards(deps);

  app.get<{ Reply: PushStatusResponse }>(
    "/api/push/status",
    { preHandler: requireAuth },
    async (request) => {
      const [row] = await db
        .select({ total: count() })
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, request.currentUser!.id));

      return {
        configured: pushService.configured,
        vapidPublicKey: pushService.vapidPublicKey,
        subscriptionCount: Number(row?.total ?? 0),
      };
    }
  );

  app.post(
    "/api/push/subscribe",
    { preHandler: requireAuth },
    async (request, reply) => {
      const input = PushSubscriptionSchema.parse(request.body);
      const userId = request.currentUser!.id;

      await db
        .insert(pushSubscriptions)
        .values({
          userId,
          endpoint: input.endpoint,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
          userAgent: request.headers["user-agent"]?.slice(0, 180) ?? null,
        })
        .onConflictDoUpdate({
          target: pushSubscriptions.endpoint,
          set: {
            userId,
            p256dh: input.keys.p256dh,
            auth: input.keys.auth,
            userAgent: request.headers["user-agent"]?.slice(0, 180) ?? null,
          },
        });

      return reply.code(201).send({ ok: true });
    }
  );

  app.post(
    "/api/push/unsubscribe",
    { preHandler: requireAuth },
    async (request) => {
      const body = request.body as { endpoint?: string } | undefined;
      if (body?.endpoint) {
        await db
          .delete(pushSubscriptions)
          .where(
            and(
              eq(pushSubscriptions.userId, request.currentUser!.id),
              eq(pushSubscriptions.endpoint, body.endpoint)
            )
          );
      } else {
        await db
          .delete(pushSubscriptions)
          .where(eq(pushSubscriptions.userId, request.currentUser!.id));
      }
      return { ok: true };
    }
  );
}

