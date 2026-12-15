import { readFile } from "node:fs/promises";
import path from "node:path";
import argon2 from "argon2";
import { and, count, desc, eq, isNull, ne, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import {
  CreateInviteSchema,
  ResetUserPasswordSchema,
  UpdateUserRoleSchema,
  UpdateUserStatusSchema,
  type AdminSystemStatusResponse,
  type AdminUserItem,
  type BackupStatusRecord,
  type InviteListItem,
} from "@maru/shared";
import type { AppEnv } from "../config/env.js";
import type { Database } from "../db/index.js";
import { invites, media, refreshTokens, users } from "../db/schema.js";
import { createAuthGuards } from "../lib/auth-middleware.js";
import { generateInviteCode } from "../lib/jwt.js";
import { checkFfmpegAvailable } from "../workers/media-processor.js";

export async function registerAdminRoutes(
  app: FastifyInstance,
  deps: { env: AppEnv; db: Database }
) {
  const { env, db } = deps;
  const { requireAdmin } = createAuthGuards(deps);

  app.get<{ Reply: AdminSystemStatusResponse }>(
    "/api/admin/system-status",
    { preHandler: requireAdmin },
    async () => {
      let dbConnected = false;
      let mediaFileCount = 0;
      let mediaTotalBytes = 0;

      try {
        await db.execute(sql`SELECT 1`);
        dbConnected = true;
        const [mediaStats] = await db
          .select({
            totalCount: count(),
            totalBytes: sql<number>`COALESCE(SUM(${media.sizeBytes}), 0)::bigint`,
          })
          .from(media);
        mediaFileCount = Number(mediaStats?.totalCount ?? 0);
        mediaTotalBytes = Number(mediaStats?.totalBytes ?? 0);
      } catch {
        dbConnected = false;
      }

      let backup: BackupStatusRecord | null = null;
      try {
        const raw = await readFile(
          path.resolve(env.MEDIA_ROOT, ".backup-status.json"),
          "utf8"
        );
        backup = JSON.parse(raw) as BackupStatusRecord;
      } catch {
        backup = null;
      }

      return {
        database: dbConnected ? "connected" : "disconnected",
        vapidConfigured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
        ffmpegAvailable: await checkFfmpegAvailable(),
        mediaFileCount,
        mediaTotalBytes,
        backup,
      };
    }
  );

  app.get<{ Reply: { invites: InviteListItem[] } }>(
    "/api/admin/invites",
    { preHandler: requireAdmin },
    async () => {
      const [allInvites, allUsers] = await Promise.all([
        db.select().from(invites).orderBy(desc(invites.createdAt)),
        db
          .select({ id: users.id, nickname: users.nickname, name: users.name })
          .from(users),
      ]);

      const userMap = new Map(allUsers.map((u) => [u.id, u]));

      const items: InviteListItem[] = allInvites.map((inv) => {
        const creator = userMap.get(inv.createdBy) ?? {
          id: inv.createdBy,
          nickname: "알 수 없음",
          name: "알 수 없음",
        };
        const usedUser = inv.usedBy ? (userMap.get(inv.usedBy) ?? null) : null;

        return {
          id: inv.id,
          code: inv.code,
          note: inv.note,
          expiresAt: inv.expiresAt.toISOString(),
          usedAt: inv.usedAt ? inv.usedAt.toISOString() : null,
          createdAt: inv.createdAt.toISOString(),
          createdBy: creator,
          usedBy: usedUser,
        };
      });

      return { invites: items };
    }
  );

  app.post("/api/admin/invites", { preHandler: requireAdmin }, async (request, reply) => {
    const input = CreateInviteSchema.parse(request.body ?? {});
    const currentUser = request.currentUser!;
    const expiresAt = new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000);

    let created: typeof invites.$inferSelect | undefined;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateInviteCode(8);
      const [inserted] = await db
        .insert(invites)
        .values({
          code,
          note: input.note ?? null,
          createdBy: currentUser.id,
          expiresAt,
        })
        .onConflictDoNothing()
        .returning();

      if (inserted) {
        created = inserted;
        break;
      }
    }

    if (!created) {
      return reply.code(500).send({ message: "초대 코드 생성에 실패했습니다. 다시 시도해 주세요." });
    }

    const item: InviteListItem = {
      id: created.id,
      code: created.code,
      note: created.note,
      expiresAt: created.expiresAt.toISOString(),
      usedAt: null,
      createdAt: created.createdAt.toISOString(),
      createdBy: {
        id: currentUser.id,
        nickname: currentUser.nickname,
        name: currentUser.name,
      },
      usedBy: null,
    };

    return reply.code(201).send({ invite: item });
  });

  app.delete<{ Params: { id: string } }>(
    "/api/admin/invites/:id",
    { preHandler: requireAdmin },
    async (request, reply) => {
      const [deleted] = await db
        .delete(invites)
        .where(and(eq(invites.id, request.params.id), isNull(invites.usedAt)))
        .returning();

      if (!deleted) {
        return reply
          .code(404)
          .send({ message: "삭제할 수 있는 미사용 초대 링크를 찾지 못했습니다." });
      }

      return { ok: true };
    }
  );

  app.get<{ Reply: { users: AdminUserItem[] } }>(
    "/api/admin/users",
    { preHandler: requireAdmin },
    async () => {
      const rows = await db.select().from(users).orderBy(users.createdAt);
      return {
        users: rows.map((u) => ({
          id: u.id,
          name: u.name,
          nickname: u.nickname,
          role: u.role,
          birthday: u.birthday,
          birthdayIsLunar: u.birthdayIsLunar,
          isActive: u.isActive,
          createdAt: u.createdAt.toISOString(),
        })),
      };
    }
  );

  app.patch<{ Params: { id: string } }>(
    "/api/admin/users/:id/status",
    { preHandler: requireAdmin },
    async (request, reply) => {
      const input = UpdateUserStatusSchema.parse(request.body);
      const targetId = request.params.id;
      const currentUser = request.currentUser!;

      if (targetId === currentUser.id && !input.isActive) {
        return reply.code(400).send({ message: "본인 계정은 비활성화할 수 없습니다." });
      }

      const updated = await db.transaction(async (tx) => {
        const [user] = await tx
          .update(users)
          .set({ isActive: input.isActive, updatedAt: new Date() })
          .where(eq(users.id, targetId))
          .returning();

        if (!user) return null;

        if (!input.isActive) {
          await tx
            .update(refreshTokens)
            .set({ revokedAt: new Date() })
            .where(and(eq(refreshTokens.userId, targetId), isNull(refreshTokens.revokedAt)));
        }

        return user;
      });

      if (!updated) {
        return reply.code(404).send({ message: "가족 구성원을 찾을 수 없습니다." });
      }

      return {
        user: {
          id: updated.id,
          name: updated.name,
          nickname: updated.nickname,
          role: updated.role,
          birthday: updated.birthday,
          birthdayIsLunar: updated.birthdayIsLunar,
          isActive: updated.isActive,
          createdAt: updated.createdAt.toISOString(),
        } satisfies AdminUserItem,
      };
    }
  );

  app.patch<{ Params: { id: string } }>(
    "/api/admin/users/:id/role",
    { preHandler: requireAdmin },
    async (request, reply) => {
      const input = UpdateUserRoleSchema.parse(request.body);
      const targetId = request.params.id;

      if (targetId === request.currentUser!.id && input.role !== "admin") {
        const otherAdmins = await db
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.role, "admin"),
              eq(users.isActive, true),
              ne(users.id, targetId)
            )
          )
          .limit(1);

        if (otherAdmins.length === 0) {
          return reply
            .code(400)
            .send({ message: "최소 한 명의 활성 관리자가 필요합니다." });
        }
      }

      const [updated] = await db
        .update(users)
        .set({ role: input.role, updatedAt: new Date() })
        .where(eq(users.id, targetId))
        .returning();

      if (!updated) {
        return reply.code(404).send({ message: "가족 구성원을 찾을 수 없습니다." });
      }

      return {
        user: {
          id: updated.id,
          name: updated.name,
          nickname: updated.nickname,
          role: updated.role,
          birthday: updated.birthday,
          birthdayIsLunar: updated.birthdayIsLunar,
          isActive: updated.isActive,
          createdAt: updated.createdAt.toISOString(),
        } satisfies AdminUserItem,
      };
    }
  );

  app.post<{ Params: { id: string } }>(
    "/api/admin/users/:id/reset-password",
    { preHandler: requireAdmin },
    async (request, reply) => {
      const input = ResetUserPasswordSchema.parse(request.body);
      const targetId = request.params.id;
      const passwordHash = await argon2.hash(input.newPassword);

      const updated = await db.transaction(async (tx) => {
        const [user] = await tx
          .update(users)
          .set({ passwordHash, updatedAt: new Date() })
          .where(eq(users.id, targetId))
          .returning();

        if (!user) return null;

        await tx
          .update(refreshTokens)
          .set({ revokedAt: new Date() })
          .where(and(eq(refreshTokens.userId, targetId), isNull(refreshTokens.revokedAt)));

        return user;
      });

      if (!updated) {
        return reply.code(404).send({ message: "가족 구성원을 찾을 수 없습니다." });
      }

      return { ok: true };
    }
  );
}

