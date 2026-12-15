import assert from "node:assert/strict";
import test from "node:test";
import argon2 from "argon2";
import { eq } from "drizzle-orm";
import { buildApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import { createDb } from "../db/index.js";
import { users } from "../db/schema.js";
import { signAccessToken } from "../lib/jwt.js";
import { lunarToSolarYmd } from "../lib/lunar.js";

test("Lunar calendar converts Chuseok 2026 and handles leap-month fallback", () => {
  // 2026년 음력 8월 15일 = 양력 2026-09-25
  assert.equal(lunarToSolarYmd(2026, 8, 15, false), "2026-09-25");
  // 윤달이 없는 해에 윤달 지정 시 평달로 폴백
  const fallback = lunarToSolarYmd(2026, 5, 3, true);
  assert.ok(fallback && /^\d{4}-\d{2}-\d{2}$/.test(fallback));
});

test("Events CRUD, lunar yearly recurrence, user birthdays, and Web Push subscribe/unsubscribe", async (t) => {
  const env = loadEnv();
  const { db, pool } = createDb(env.DATABASE_URL);
  const app = await buildApp({ env, db });

  t.after(async () => {
    await app.close();
    await pool.end();
  });

  const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const passwordHash = await argon2.hash("1234");
  const [testUser] = await db
    .insert(users)
    .values({
      name: "캘린더테스터",
      nickname: `test-cal-${uniqueSuffix}`,
      role: "member",
      birthday: "1990-08-15",
      birthdayIsLunar: true,
      passwordHash,
      isActive: true,
    })
    .returning();

  assert.ok(testUser);
  const accessCookie = signAccessToken(
    { sub: testUser.id, role: "member" },
    env.JWT_ACCESS_SECRET,
    300
  );

  try {
    // 1. Create lunar yearly anniversary event (음력 8월 15일)
    const createRes = await app.inject({
      method: "POST",
      url: "/api/events",
      cookies: { maru_access: accessCookie },
      payload: {
        title: "테스트 추석 가족 모임",
        description: "큰집 모임",
        startAt: "2025-08-15T00:00:00+09:00",
        isAllDay: true,
        recurrence: "yearly",
        calendarType: "lunar",
        isLeapMonth: false,
        eventType: "memorial",
      },
    });
    assert.equal(createRes.statusCode, 201);
    const createdEvent = (createRes.json() as { event: { id: string } }).event;

    // 2. Query September 2026 -> both event and lunar birthday land on 2026-09-25
    const listRes = await app.inject({
      method: "GET",
      url: "/api/events?start=2026-09-01&end=2026-09-30",
      cookies: { maru_access: accessCookie },
    });
    assert.equal(listRes.statusCode, 200);
    const body = listRes.json() as {
      occurrences: Array<{
        eventId: string | null;
        source: string;
        title: string;
        occurrenceDate: string;
        lunarDateLabel: string | null;
      }>;
    };

    const matchedEvent = body.occurrences.find(
      (o) => o.eventId === createdEvent.id
    );
    assert.ok(matchedEvent);
    assert.equal(matchedEvent.occurrenceDate, "2026-09-25");
    assert.equal(matchedEvent.lunarDateLabel, "음력 8월 15일");

    const matchedBirthday = body.occurrences.find(
      (o) =>
        o.source === "user_birthday" &&
        o.title === `${testUser.nickname} 생일`
    );
    assert.ok(matchedBirthday);
    assert.equal(matchedBirthday.occurrenceDate, "2026-09-25");

    // 3. Update and delete event
    const patchRes = await app.inject({
      method: "PATCH",
      url: `/api/events/${createdEvent.id}`,
      cookies: { maru_access: accessCookie },
      payload: { title: "수정된 가족 모임" },
    });
    assert.equal(patchRes.statusCode, 200);

    const delRes = await app.inject({
      method: "DELETE",
      url: `/api/events/${createdEvent.id}`,
      cookies: { maru_access: accessCookie },
    });
    assert.equal(delRes.statusCode, 200);

    // 4. Web Push status, subscribe, unsubscribe
    const pushStatusRes = await app.inject({
      method: "GET",
      url: "/api/push/status",
      cookies: { maru_access: accessCookie },
    });
    assert.equal(pushStatusRes.statusCode, 200);

    const subEndpoint = `https://push.example/sub/${uniqueSuffix}`;
    const subRes = await app.inject({
      method: "POST",
      url: "/api/push/subscribe",
      cookies: { maru_access: accessCookie },
      payload: {
        endpoint: subEndpoint,
        keys: { p256dh: "test-p256dh", auth: "test-auth" },
      },
    });
    assert.equal(subRes.statusCode, 201);

    const unsubRes = await app.inject({
      method: "POST",
      url: "/api/push/unsubscribe",
      cookies: { maru_access: accessCookie },
      payload: { endpoint: subEndpoint },
    });
    assert.equal(unsubRes.statusCode, 200);
  } finally {
    await db.delete(users).where(eq(users.id, testUser.id));
  }
});

