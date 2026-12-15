import assert from "node:assert/strict";
import test from "node:test";
import { count } from "drizzle-orm";
import { buildApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import { createDb } from "../db/index.js";
import { chatRooms, users } from "../db/schema.js";
import { signAccessToken, verifyAccessToken } from "../lib/jwt.js";

test("JWT sign and verify round-trip and tampering rejection", () => {
  const secret = "test-secret-key-at-least-32-chars-long";
  const token = signAccessToken({ sub: "user-1", role: "admin" }, secret, 60);

  const decoded = verifyAccessToken(token, secret);
  assert.ok(decoded);
  assert.equal(decoded.sub, "user-1");
  assert.equal(decoded.role, "admin");

  assert.equal(verifyAccessToken(`${token}tampered`, secret), null);
  assert.equal(verifyAccessToken(token, "wrong-secret"), null);
});

test("Auth & Admin full lifecycle (setup -> invite -> register -> refresh -> admin actions)", async (t) => {
  const env = loadEnv();
  const { db, pool } = createDb(env.DATABASE_URL);
  const app = await buildApp({ env, db });

  t.after(async () => {
    await app.close();
    await pool.end();
  });

  const [existing] = await db.select({ total: count() }).from(users);
  if (Number(existing?.total ?? 0) > 0) {
    t.skip("Database already has users; skipping destructive lifecycle test.");
    return;
  }

  try {
    // 1. Initial status needs setup
    const statusRes1 = await app.inject({ method: "GET", url: "/api/auth/status" });
    assert.equal(statusRes1.statusCode, 200);
    assert.deepEqual(statusRes1.json(), { needsSetup: true });

    // 2. Setup initial admin
    const setupRes = await app.inject({
      method: "POST",
      url: "/api/auth/setup",
      payload: {
        name: "홍길동",
        nickname: "테스트관리자",
        password: "1234",
        birthday: "1985-05-05",
        birthdayIsLunar: false,
      },
    });
    assert.equal(setupRes.statusCode, 201);
    const adminCookies = setupRes.cookies;
    const adminAccess = adminCookies.find((c) => c.name === "maru_access")?.value;
    assert.ok(adminAccess);

    // 3. Setup cannot run a second time
    const setupAgain = await app.inject({
      method: "POST",
      url: "/api/auth/setup",
      payload: { name: "A", nickname: "두번째", password: "1234" },
    });
    assert.equal(setupAgain.statusCode, 409);

    // 4. Admin creates invite
    const inviteRes = await app.inject({
      method: "POST",
      url: "/api/admin/invites",
      cookies: { maru_access: adminAccess },
      payload: { note: "엄마 초대", expiresInDays: 7 },
    });
    assert.equal(inviteRes.statusCode, 201);
    const inviteCode = (inviteRes.json() as { invite: { code: string } }).invite.code;
    assert.equal(inviteCode.length, 8);

    // 5. Public invite check succeeds
    const checkInvite = await app.inject({
      method: "GET",
      url: `/api/invites/${inviteCode}`,
    });
    assert.equal(checkInvite.statusCode, 200);
    assert.equal((checkInvite.json() as { valid: boolean }).valid, true);

    // 6. Member registers with invite
    const regRes = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: {
        code: inviteCode,
        name: "김영희",
        nickname: "엄마",
        password: "5678",
      },
    });
    assert.equal(regRes.statusCode, 201);
    const memberBody = regRes.json() as { user: { id: string; role: string } };
    assert.equal(memberBody.user.role, "member");
    const memberRefresh = regRes.cookies.find((c) => c.name === "maru_refresh")?.value;
    assert.ok(memberRefresh);

    // 7. Used invite cannot be reused
    const usedCheck = await app.inject({
      method: "GET",
      url: `/api/invites/${inviteCode}`,
    });
    assert.deepEqual(usedCheck.json(), { valid: false, reason: "used" });

    // 8. Member refreshes token (rotates refresh token)
    const refreshRes = await app.inject({
      method: "POST",
      url: "/api/auth/refresh",
      cookies: { maru_refresh: memberRefresh },
    });
    assert.equal(refreshRes.statusCode, 200);
    const rotatedRefresh = refreshRes.cookies.find(
      (c) => c.name === "maru_refresh"
    )?.value;
    assert.ok(rotatedRefresh);
    assert.notEqual(rotatedRefresh, memberRefresh);

    // Old refresh token is rejected after rotation
    const replayRes = await app.inject({
      method: "POST",
      url: "/api/auth/refresh",
      cookies: { maru_refresh: memberRefresh },
    });
    assert.equal(replayRes.statusCode, 401);

    // 9. Admin deactivates member -> refresh fails immediately
    const deactivateRes = await app.inject({
      method: "PATCH",
      url: `/api/admin/users/${memberBody.user.id}/status`,
      cookies: { maru_access: adminAccess },
      payload: { isActive: false },
    });
    assert.equal(deactivateRes.statusCode, 200);

    const deactivatedRefresh = await app.inject({
      method: "POST",
      url: "/api/auth/refresh",
      cookies: { maru_refresh: rotatedRefresh },
    });
    assert.equal(deactivatedRefresh.statusCode, 401);

    // 10. Admin reactivates & resets member password
    const reactivateRes = await app.inject({
      method: "PATCH",
      url: `/api/admin/users/${memberBody.user.id}/status`,
      cookies: { maru_access: adminAccess },
      payload: { isActive: true },
    });
    assert.equal(reactivateRes.statusCode, 200);

    const resetRes = await app.inject({
      method: "POST",
      url: `/api/admin/users/${memberBody.user.id}/reset-password`,
      cookies: { maru_access: adminAccess },
      payload: { newPassword: "9999" },
    });
    assert.equal(resetRes.statusCode, 200);

    const loginRes = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { nickname: "엄마", password: "9999" },
    });
    assert.equal(loginRes.statusCode, 200);
  } finally {
    // Clean up test rows so local dev DB remains clean for initial /setup
    await db.delete(chatRooms);
    await db.delete(users);
  }
});

