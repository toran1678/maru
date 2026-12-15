import { eq } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AuthUser } from "@maru/shared";
import type { AppEnv } from "../config/env.js";
import type { Database } from "../db/index.js";
import { users } from "../db/schema.js";
import { ACCESS_COOKIE_NAME } from "./cookies.js";
import { verifyAccessToken } from "./jwt.js";

export type UserRow = typeof users.$inferSelect;

declare module "fastify" {
  interface FastifyRequest {
    currentUser?: UserRow;
  }
}

export function serializeAuthUser(user: UserRow): AuthUser {
  return {
    id: user.id,
    name: user.name,
    nickname: user.nickname,
    avatarUrl: user.avatarUrl,
    role: user.role,
    birthday: user.birthday,
    birthdayIsLunar: user.birthdayIsLunar,
    isActive: user.isActive,
    largeTextMode: user.largeTextMode,
    pushPreferences: user.pushPreferences,
    createdAt: user.createdAt.toISOString(),
  };
}

export function createAuthGuards(deps: { env: AppEnv; db: Database }) {
  const { env, db } = deps;

  async function requireAuth(request: FastifyRequest, reply: FastifyReply) {
    const token = request.cookies[ACCESS_COOKIE_NAME];
    if (!token) {
      return reply.code(401).send({ message: "로그인이 필요합니다." });
    }

    const payload = verifyAccessToken(token, env.JWT_ACCESS_SECRET);
    if (!payload) {
      return reply.code(401).send({ message: "세션이 만료되었습니다." });
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, payload.sub))
      .limit(1);

    if (!user || !user.isActive) {
      return reply.code(401).send({ message: "유효하지 않거나 비활성화된 계정입니다." });
    }

    request.currentUser = user;
  }

  async function requireAdmin(request: FastifyRequest, reply: FastifyReply) {
    await requireAuth(request, reply);
    if (reply.sent) return;

    if (request.currentUser?.role !== "admin") {
      return reply.code(403).send({ message: "관리자 권한이 필요합니다." });
    }
  }

  return { requireAuth, requireAdmin };
}

