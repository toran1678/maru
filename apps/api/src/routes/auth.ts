import argon2 from "argon2";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import {
  LoginSchema,
  RegisterWithInviteSchema,
  SetupAdminSchema,
  UpdateMeSchema,
  type AuthStatusResponse,
  type InviteValidationResponse,
} from "@maru/shared";
import type { AppEnv } from "../config/env.js";
import type { Database } from "../db/index.js";
import { chatMembers, chatRooms, invites, refreshTokens, users } from "../db/schema.js";
import {
  createAuthGuards,
  serializeAuthUser,
  type UserRow,
} from "../lib/auth-middleware.js";
import {
  ACCESS_TTL_SECONDS,
  REFRESH_COOKIE_NAME,
  REFRESH_TTL_SECONDS,
  clearAuthCookies,
  setAuthCookies,
} from "../lib/cookies.js";
import { generateOpaqueToken, sha256Hex, signAccessToken } from "../lib/jwt.js";

type DbOrTx = Pick<Database, "insert" | "select" | "update">;

class HttpError extends Error {
  constructor(
    public statusCode: number,
    message: string
  ) {
    super(message);
  }
}

async function createSessionTokens(
  db: DbOrTx,
  env: AppEnv,
  user: UserRow,
  deviceLabel?: string
) {
  const accessToken = signAccessToken(
    { sub: user.id, role: user.role },
    env.JWT_ACCESS_SECRET,
    ACCESS_TTL_SECONDS
  );
  const rawRefreshToken = generateOpaqueToken(48);
  const expiresAt = new Date(Date.now() + REFRESH_TTL_SECONDS * 1000);

  await db.insert(refreshTokens).values({
    userId: user.id,
    tokenHash: sha256Hex(rawRefreshToken),
    deviceLabel: deviceLabel ?? null,
    expiresAt,
  });

  return { accessToken, refreshToken: rawRefreshToken };
}

export async function registerAuthRoutes(
  app: FastifyInstance,
  deps: { env: AppEnv; db: Database }
) {
  const { env, db } = deps;
  const { requireAuth } = createAuthGuards(deps);

  app.get<{ Reply: AuthStatusResponse }>("/api/auth/status", async () => {
    const [row] = await db.select({ total: count() }).from(users);
    return { needsSetup: Number(row?.total ?? 0) === 0 };
  });

  app.post("/api/auth/setup", async (request, reply) => {
    const input = SetupAdminSchema.parse(request.body);
    const passwordHash = await argon2.hash(input.password);

    const result = await db.transaction(async (tx) => {
      const [existing] = await tx.select({ total: count() }).from(users);
      if (Number(existing?.total ?? 0) > 0) {
        throw new HttpError(409, "이미 초기 관리자 설정이 완료되었습니다.");
      }

      const [adminUser] = await tx
        .insert(users)
        .values({
          name: input.name,
          nickname: input.nickname,
          role: "admin",
          birthday: input.birthday ?? null,
          birthdayIsLunar: input.birthdayIsLunar,
          passwordHash,
          isActive: true,
        })
        .returning();

      if (!adminUser) {
        throw new HttpError(500, "관리자 계정 생성에 실패했습니다.");
      }

      const [familyRoom] = await tx
        .insert(chatRooms)
        .values({
          name: "전체 가족",
          type: "family",
          createdBy: adminUser.id,
        })
        .returning();

      if (familyRoom) {
        await tx.insert(chatMembers).values({
          roomId: familyRoom.id,
          userId: adminUser.id,
        });
      }

      const tokens = await createSessionTokens(
        tx,
        env,
        adminUser,
        request.headers["user-agent"]?.slice(0, 60)
      );

      return { user: adminUser, tokens };
    });

    setAuthCookies(reply, env, result.tokens);
    return reply.code(201).send({ user: serializeAuthUser(result.user) });
  });

  app.get<{ Params: { code: string }; Reply: InviteValidationResponse }>(
    "/api/invites/:code",
    async (request) => {
      const normalizedCode = request.params.code.trim().toUpperCase();
      const [invite] = await db
        .select()
        .from(invites)
        .where(eq(invites.code, normalizedCode))
        .limit(1);

      if (!invite) {
        return { valid: false, reason: "not_found" };
      }
      if (invite.usedAt !== null) {
        return { valid: false, reason: "used" };
      }
      if (invite.expiresAt <= new Date()) {
        return { valid: false, reason: "expired" };
      }

      return {
        valid: true,
        note: invite.note,
        expiresAt: invite.expiresAt.toISOString(),
      };
    }
  );

  app.post(
    "/api/auth/register",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "5 minutes",
        },
      },
    },
    async (request, reply) => {
      const input = RegisterWithInviteSchema.parse(request.body);
      const normalizedCode = input.code.trim().toUpperCase();
      const passwordHash = await argon2.hash(input.password);

      const result = await db.transaction(async (tx) => {
        const [invite] = await tx
          .select()
          .from(invites)
          .where(eq(invites.code, normalizedCode))
          .limit(1);

        if (!invite) {
          throw new HttpError(404, "존재하지 않는 초대 코드입니다.");
        }
        if (invite.usedAt !== null) {
          throw new HttpError(409, "이미 사용된 초대 링크입니다.");
        }
        if (invite.expiresAt <= new Date()) {
          throw new HttpError(410, "만료된 초대 링크입니다. 관리자에게 새 링크를 요청해 주세요.");
        }

        const [createdUser] = await tx
          .insert(users)
          .values({
            name: input.name,
            nickname: input.nickname,
            role: "member",
            birthday: input.birthday ?? null,
            birthdayIsLunar: input.birthdayIsLunar,
            passwordHash,
            isActive: true,
          })
          .returning();

        if (!createdUser) {
          throw new HttpError(500, "회원가입 처리에 실패했습니다.");
        }

        const [consumedInvite] = await tx
          .update(invites)
          .set({
            usedBy: createdUser.id,
            usedAt: new Date(),
          })
          .where(and(eq(invites.id, invite.id), isNull(invites.usedAt)))
          .returning();

        if (!consumedInvite) {
          throw new HttpError(409, "이미 사용된 초대 링크입니다.");
        }

        const familyRooms = await tx
          .select()
          .from(chatRooms)
          .where(eq(chatRooms.type, "family"));

        for (const room of familyRooms) {
          await tx
            .insert(chatMembers)
            .values({
              roomId: room.id,
              userId: createdUser.id,
            })
            .onConflictDoNothing();
        }

        const tokens = await createSessionTokens(
          tx,
          env,
          createdUser,
          input.deviceLabel ?? request.headers["user-agent"]?.slice(0, 60)
        );

        return { user: createdUser, tokens };
      });

      setAuthCookies(reply, env, result.tokens);
      return reply.code(201).send({ user: serializeAuthUser(result.user) });
    }
  );

  app.post(
    "/api/auth/login",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "5 minutes",
        },
      },
    },
    async (request, reply) => {
      const input = LoginSchema.parse(request.body);

      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.nickname, input.nickname))
        .limit(1);

      if (!user) {
        return reply.code(401).send({ message: "닉네임 또는 비밀번호가 올바르지 않습니다." });
      }

      const validPassword = await argon2.verify(user.passwordHash, input.password);
      if (!validPassword) {
        return reply.code(401).send({ message: "닉네임 또는 비밀번호가 올바르지 않습니다." });
      }

      if (!user.isActive) {
        return reply
          .code(403)
          .send({ message: "비활성화된 계정입니다. 가족 관리자에게 문의해 주세요." });
      }

      const tokens = await createSessionTokens(
        db,
        env,
        user,
        input.deviceLabel ?? request.headers["user-agent"]?.slice(0, 60)
      );

      setAuthCookies(reply, env, tokens);
      return reply.send({ user: serializeAuthUser(user) });
    }
  );

  app.post("/api/auth/refresh", async (request, reply) => {
    const rawRefreshToken = request.cookies[REFRESH_COOKIE_NAME];
    if (!rawRefreshToken) {
      clearAuthCookies(reply, env);
      return reply.code(401).send({ message: "세션이 만료되었습니다. 다시 로그인해 주세요." });
    }

    const tokenHash = sha256Hex(rawRefreshToken);
    const now = new Date();

    const rotated = await db.transaction(async (tx) => {
      const [tokenRow] = await tx
        .select()
        .from(refreshTokens)
        .where(
          and(
            eq(refreshTokens.tokenHash, tokenHash),
            isNull(refreshTokens.revokedAt),
            gt(refreshTokens.expiresAt, now)
          )
        )
        .limit(1);

      if (!tokenRow) return null;

      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.id, tokenRow.userId))
        .limit(1);

      if (!user || !user.isActive) return null;

      const [revoked] = await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(refreshTokens.id, tokenRow.id), isNull(refreshTokens.revokedAt)))
        .returning();

      if (!revoked) return null;

      const tokens = await createSessionTokens(
        tx,
        env,
        user,
        tokenRow.deviceLabel ?? undefined
      );

      return { user, tokens };
    });

    if (!rotated) {
      clearAuthCookies(reply, env);
      return reply.code(401).send({ message: "세션이 만료되었습니다. 다시 로그인해 주세요." });
    }

    setAuthCookies(reply, env, rotated.tokens);
    return reply.send({ user: serializeAuthUser(rotated.user) });
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const rawRefreshToken = request.cookies[REFRESH_COOKIE_NAME];
    if (rawRefreshToken) {
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.tokenHash, sha256Hex(rawRefreshToken)));
    }

    clearAuthCookies(reply, env);
    return reply.send({ ok: true });
  });

  app.get("/api/auth/me", { preHandler: requireAuth }, async (request) => {
    return { user: serializeAuthUser(request.currentUser!) };
  });

  app.patch("/api/auth/me", { preHandler: requireAuth }, async (request, reply) => {
    const input = UpdateMeSchema.parse(request.body);
    const currentUser = request.currentUser!;

    let nextPasswordHash: string | undefined;
    if (input.newPassword) {
      if (!input.currentPassword) {
        return reply.code(400).send({ message: "현재 비밀번호를 입력해 주세요." });
      }
      const matches = await argon2.verify(currentUser.passwordHash, input.currentPassword);
      if (!matches) {
        return reply.code(400).send({ message: "현재 비밀번호가 일치하지 않습니다." });
      }
      nextPasswordHash = await argon2.hash(input.newPassword);
    }

    const [updated] = await db
      .update(users)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.nickname !== undefined ? { nickname: input.nickname } : {}),
        ...(input.birthday !== undefined ? { birthday: input.birthday } : {}),
        ...(input.birthdayIsLunar !== undefined
          ? { birthdayIsLunar: input.birthdayIsLunar }
          : {}),
        ...(input.largeTextMode !== undefined
          ? { largeTextMode: input.largeTextMode }
          : {}),
        ...(input.pushPreferences !== undefined
          ? { pushPreferences: input.pushPreferences }
          : {}),
        ...(nextPasswordHash !== undefined ? { passwordHash: nextPasswordHash } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, currentUser.id))
      .returning();

    if (!updated) {
      return reply.code(404).send({ message: "사용자를 찾을 수 없습니다." });
    }

    return { user: serializeAuthUser(updated) };
  });
}

export { HttpError };

