import { and, eq, inArray, ne } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import webpush from "web-push";
import type { PushPreferences } from "@maru/shared";
import type { AppEnv } from "../config/env.js";
import type { Database } from "../db/index.js";
import { pushSubscriptions, users } from "../db/schema.js";
import { formatKstDate } from "../lib/lunar.js";
import { computeOccurrencesInRange } from "../routes/events.js";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export function createPushService(deps: {
  env: AppEnv;
  db: Database;
  logger?: FastifyBaseLogger;
}) {
  const { env, db, logger } = deps;
  const configured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

  if (configured) {
    webpush.setVapidDetails(
      env.VAPID_SUBJECT,
      env.VAPID_PUBLIC_KEY,
      env.VAPID_PRIVATE_KEY
    );
  }

  async function sendToUsers(
    targetUserIds: string[],
    category: keyof PushPreferences,
    payload: PushPayload
  ) {
    if (!configured || targetUserIds.length === 0) return;

    const activeUsers = await db
      .select({
        id: users.id,
        pushPreferences: users.pushPreferences,
      })
      .from(users)
      .where(and(inArray(users.id, targetUserIds), eq(users.isActive, true)));

    const allowedIds = activeUsers
      .filter((u) => u.pushPreferences[category] !== false)
      .map((u) => u.id);

    if (allowedIds.length === 0) return;

    const subs = await db
      .select()
      .from(pushSubscriptions)
      .where(inArray(pushSubscriptions.userId, allowedIds));

    if (subs.length === 0) return;

    const bodyText = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url ?? "/feed",
      tag: payload.tag ?? "maru-notification",
    });

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            bodyText
          );
        } catch (err) {
          const statusCode = (err as { statusCode?: number }).statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await db
              .delete(pushSubscriptions)
              .where(eq(pushSubscriptions.id, sub.id));
          } else {
            logger?.warn({ err, subscriptionId: sub.id }, "Web Push send failed");
          }
        }
      })
    );
  }

  async function notifyAllExcept(
    excludeUserId: string,
    category: keyof PushPreferences,
    payload: PushPayload
  ) {
    if (!configured) return;
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.isActive, true), ne(users.id, excludeUserId)));
    await sendToUsers(
      rows.map((r) => r.id),
      category,
      payload
    );
  }

  async function sendUpcomingEventReminders() {
    if (!configured) return;

    const now = new Date();
    const todayYmd = formatKstDate(now);
    const threeDaysLaterYmd = formatKstDate(
      new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000)
    );

    const occurrences = await computeOccurrencesInRange(db, {
      startYmd: todayYmd,
      endYmd: threeDaysLaterYmd,
      todayYmd,
    });

    const dueItems = occurrences.filter((o) => o.dDay === 0 || o.dDay === 3);
    if (dueItems.length === 0) return;

    const activeUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.isActive, true));
    const allUserIds = activeUsers.map((u) => u.id);

    for (const item of dueItems) {
      const label = item.dDay === 0 ? "오늘" : "3일 뒤";
      const lunarSuffix = item.lunarDateLabel ? ` (${item.lunarDateLabel})` : "";
      await sendToUsers(allUserIds, "events", {
        title: `가족 일정 알림 · ${label}`,
        body: `${item.title}${lunarSuffix}`,
        url: "/calendar",
        tag: `maru-event-${item.id}`,
      });
    }
  }

  return {
    configured,
    vapidPublicKey: configured ? env.VAPID_PUBLIC_KEY : null,
    sendToUsers,
    notifyAllExcept,
    sendUpcomingEventReminders,
  };
}

export type PushService = ReturnType<typeof createPushService>;

