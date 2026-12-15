import { randomUUID } from "node:crypto";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import {
  CreateChatRoomSchema,
  SaveChatMediaToFeedSchema,
  SendChatMessageSchema,
  type ChatMessageItem,
  type ChatMessagesResponse,
  type ChatRoomListResponse,
  type ChatRoomSummary,
  type FamilyAuthorItem,
} from "@maru/shared";
import type { AppEnv } from "../config/env.js";
import type { Database } from "../db/index.js";
import {
  chatMembers,
  chatMessages,
  chatRooms,
  media,
  posts,
  users,
} from "../db/schema.js";
import { createAuthGuards } from "../lib/auth-middleware.js";
import { safeResolveMediaPath, serializeMediaItem } from "../lib/media-files.js";
import type { ChatRealtimeHub } from "../lib/socket.js";
import type { PushService } from "../services/push.js";

async function ensureFamilyMembership(db: Database, userId: string) {
  let familyRooms = await db
    .select()
    .from(chatRooms)
    .where(eq(chatRooms.type, "family"));

  if (familyRooms.length === 0) {
    const [created] = await db
      .insert(chatRooms)
      .values({
        name: "전체 가족",
        type: "family",
        createdBy: userId,
      })
      .returning();
    if (created) {
      familyRooms = [created];
    }
  }

  for (const room of familyRooms) {
    await db
      .insert(chatMembers)
      .values({
        roomId: room.id,
        userId,
      })
      .onConflictDoNothing();
  }
}

async function hydrateMessages(
  db: Database,
  rows: Array<typeof chatMessages.$inferSelect>
): Promise<ChatMessageItem[]> {
  if (rows.length === 0) return [];

  const senderIds = Array.from(new Set(rows.map((r) => r.senderId)));
  const mediaIds = Array.from(
    new Set(rows.map((r) => r.mediaId).filter((v): v is string => Boolean(v)))
  );

  const [senderRows, mediaRows] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        nickname: users.nickname,
        avatarUrl: users.avatarUrl,
        role: users.role,
      })
      .from(users)
      .where(inArray(users.id, senderIds)),
    mediaIds.length > 0
      ? db.select().from(media).where(inArray(media.id, mediaIds))
      : Promise.resolve([]),
  ]);

  const senderMap = new Map<string, FamilyAuthorItem>(
    senderRows.map((u) => [u.id, u])
  );
  const mediaMap = new Map(mediaRows.map((m) => [m.id, serializeMediaItem(m)]));

  return rows.map((row) => ({
    id: row.id,
    roomId: row.roomId,
    content: row.content,
    media: row.mediaId ? (mediaMap.get(row.mediaId) ?? null) : null,
    sender: senderMap.get(row.senderId) ?? {
      id: row.senderId,
      name: "알 수 없음",
      nickname: "탈퇴한 가족",
      avatarUrl: null,
      role: "member",
    },
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function registerChatRoutes(
  app: FastifyInstance,
  deps: {
    env: AppEnv;
    db: Database;
    pushService?: PushService;
    getChatHub?: () => ChatRealtimeHub | null;
  }
) {
  const { env, db, pushService, getChatHub } = deps;
  const { requireAuth } = createAuthGuards(deps);

  app.get<{ Reply: ChatRoomListResponse }>(
    "/api/chat/rooms",
    { preHandler: requireAuth },
    async (request) => {
      const currentUser = request.currentUser!;
      await ensureFamilyMembership(db, currentUser.id);

      const myMemberships = await db
        .select({
          room: chatRooms,
          lastReadMessageId: chatMembers.lastReadMessageId,
        })
        .from(chatMembers)
        .innerJoin(chatRooms, eq(chatMembers.roomId, chatRooms.id))
        .where(eq(chatMembers.userId, currentUser.id))
        .orderBy(asc(chatRooms.type), asc(chatRooms.createdAt));

      if (myMemberships.length === 0) {
        return { rooms: [], totalUnread: 0 };
      }

      const roomIds = myMemberships.map((m) => m.room.id);

      const memberCounts = await db
        .select({
          roomId: chatMembers.roomId,
          total: count(),
        })
        .from(chatMembers)
        .where(inArray(chatMembers.roomId, roomIds))
        .groupBy(chatMembers.roomId);

      const countMap = new Map(
        memberCounts.map((c) => [c.roomId, Number(c.total)])
      );

      const rooms: ChatRoomSummary[] = [];
      let totalUnread = 0;

      for (const { room, lastReadMessageId } of myMemberships) {
        const [latestRow] = await db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.roomId, room.id))
          .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
          .limit(1);

        let lastMessage: ChatMessageItem | null = null;
        if (latestRow) {
          const [hydrated] = await hydrateMessages(db, [latestRow]);
          lastMessage = hydrated ?? null;
        }

        let unreadCount = 0;
        if (!lastReadMessageId) {
          const [cnt] = await db
            .select({ total: count() })
            .from(chatMessages)
            .where(
              and(
                eq(chatMessages.roomId, room.id),
                ne(chatMessages.senderId, currentUser.id)
              )
            );
          unreadCount = Number(cnt?.total ?? 0);
        } else {
          const [cnt] = await db
            .select({ total: count() })
            .from(chatMessages)
            .where(
              and(
                eq(chatMessages.roomId, room.id),
                ne(chatMessages.senderId, currentUser.id),
                sql`(${chatMessages.createdAt}, ${chatMessages.id}) > (SELECT m.created_at, m.id FROM chat_messages m WHERE m.id = ${lastReadMessageId})`
              )
            );
          unreadCount = Number(cnt?.total ?? 0);
        }

        totalUnread += unreadCount;
        rooms.push({
          id: room.id,
          name: room.name,
          type: room.type,
          memberCount: countMap.get(room.id) ?? 1,
          unreadCount,
          lastMessage,
          createdAt: room.createdAt.toISOString(),
        });
      }

      // Sort: family room first, then newest activity
      rooms.sort((a, b) => {
        if (a.type !== b.type) return a.type === "family" ? -1 : 1;
        const aTime = a.lastMessage?.createdAt ?? a.createdAt;
        const bTime = b.lastMessage?.createdAt ?? b.createdAt;
        return bTime.localeCompare(aTime);
      });

      return { rooms, totalUnread };
    }
  );

  app.post("/api/chat/rooms", { preHandler: requireAuth }, async (request, reply) => {
    const input = CreateChatRoomSchema.parse(request.body);
    const currentUser = request.currentUser!;
    const memberSet = Array.from(new Set([currentUser.id, ...input.memberIds]));

    const activeMembers = await db
      .select({ id: users.id })
      .from(users)
      .where(and(inArray(users.id, memberSet), eq(users.isActive, true)));

    if (activeMembers.length < 2) {
      return reply
        .code(400)
        .send({ message: "소그룹방은 최소 2명 이상의 가족이 필요합니다." });
    }

    const room = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(chatRooms)
        .values({
          name: input.name,
          type: "group",
          createdBy: currentUser.id,
        })
        .returning();

      if (!created) throw new Error("Failed to create chat room");

      await tx.insert(chatMembers).values(
        activeMembers.map((m) => ({
          roomId: created.id,
          userId: m.id,
        }))
      );

      return created;
    });

    const hub = getChatHub?.();
    if (hub) {
      for (const m of activeMembers) {
        hub.io.to(`user:${m.id}`).emit("chat:room-updated", { roomId: room.id });
      }
    }

    const summary: ChatRoomSummary = {
      id: room.id,
      name: room.name,
      type: room.type,
      memberCount: activeMembers.length,
      unreadCount: 0,
      lastMessage: null,
      createdAt: room.createdAt.toISOString(),
    };

    return reply.code(201).send({ room: summary });
  });

  app.get<{
    Params: { roomId: string };
    Querystring: { cursor?: string; limit?: string };
    Reply: ChatMessagesResponse;
  }>(
    "/api/chat/rooms/:roomId/messages",
    { preHandler: requireAuth },
    async (request, reply) => {
      const { roomId } = request.params;
      const currentUser = request.currentUser!;
      const limit = Math.min(
        50,
        Math.max(1, Number.parseInt(request.query.limit ?? "30", 10) || 30)
      );

      const [membership] = await db
        .select()
        .from(chatMembers)
        .where(
          and(
            eq(chatMembers.roomId, roomId),
            eq(chatMembers.userId, currentUser.id)
          )
        )
        .limit(1);

      if (!membership) {
        return reply
          .code(403)
          .send({ message: "이 채팅방에 참여하고 있지 않습니다." } as never);
      }

      const [roomRow] = await db
        .select()
        .from(chatRooms)
        .where(eq(chatRooms.id, roomId))
        .limit(1);

      if (!roomRow) {
        return reply
          .code(404)
          .send({ message: "채팅방을 찾을 수 없습니다." } as never);
      }

      const conditions = [eq(chatMessages.roomId, roomId)];
      if (request.query.cursor) {
        const [isoStr, cursorId] = request.query.cursor.split("|");
        const cursorDate = isoStr ? new Date(isoStr) : null;
        if (cursorDate && !Number.isNaN(cursorDate.getTime()) && cursorId) {
          conditions.push(
            or(
              lt(chatMessages.createdAt, cursorDate),
              and(
                eq(chatMessages.createdAt, cursorDate),
                lt(chatMessages.id, cursorId)
              )
            )!
          );
        }
      }

      const [memberRows, msgRows] = await Promise.all([
        db
          .select({
            id: users.id,
            name: users.name,
            nickname: users.nickname,
            avatarUrl: users.avatarUrl,
            role: users.role,
          })
          .from(chatMembers)
          .innerJoin(users, eq(chatMembers.userId, users.id))
          .where(eq(chatMembers.roomId, roomId))
          .orderBy(asc(users.createdAt)),
        db
          .select()
          .from(chatMessages)
          .where(and(...conditions))
          .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
          .limit(limit + 1),
      ]);

      const hasMore = msgRows.length > limit;
      const slicedDesc = hasMore ? msgRows.slice(0, limit) : msgRows;
      const oldest = slicedDesc[slicedDesc.length - 1];
      const nextCursor =
        hasMore && oldest
          ? `${oldest.createdAt.toISOString()}|${oldest.id}`
          : null;

      // Return chronological ASC order for rendering
      const chronological = [...slicedDesc].reverse();
      const hydrated = await hydrateMessages(db, chronological);

      return {
        room: {
          id: roomRow.id,
          name: roomRow.name,
          type: roomRow.type,
          members: memberRows,
        },
        messages: hydrated,
        nextCursor,
      };
    }
  );

  app.post<{ Params: { roomId: string } }>(
    "/api/chat/rooms/:roomId/messages",
    { preHandler: requireAuth },
    async (request, reply) => {
      const { roomId } = request.params;
      const input = SendChatMessageSchema.parse(request.body);
      const currentUser = request.currentUser!;

      const [membership] = await db
        .select()
        .from(chatMembers)
        .where(
          and(
            eq(chatMembers.roomId, roomId),
            eq(chatMembers.userId, currentUser.id)
          )
        )
        .limit(1);

      if (!membership) {
        return reply.code(403).send({ message: "이 채팅방에 참여하고 있지 않습니다." });
      }

      if (input.mediaId) {
        const [mediaRow] = await db
          .select()
          .from(media)
          .where(
            and(
              eq(media.id, input.mediaId),
              eq(media.uploaderId, currentUser.id)
            )
          )
          .limit(1);

        if (!mediaRow) {
          return reply.code(400).send({ message: "첨부할 미디어를 찾을 수 없습니다." });
        }
      }

      const [created] = await db
        .insert(chatMessages)
        .values({
          roomId,
          senderId: currentUser.id,
          content: input.content ?? null,
          mediaId: input.mediaId ?? null,
        })
        .returning();

      if (!created) {
        return reply.code(500).send({ message: "메시지 전송에 실패했습니다." });
      }

      await db
        .update(chatMembers)
        .set({ lastReadMessageId: created.id })
        .where(
          and(
            eq(chatMembers.roomId, roomId),
            eq(chatMembers.userId, currentUser.id)
          )
        );

      const [hydrated] = await hydrateMessages(db, [created]);

      const [roomRow] = await db
        .select()
        .from(chatRooms)
        .where(eq(chatRooms.id, roomId))
        .limit(1);

      const allMembers = await db
        .select({ userId: chatMembers.userId })
        .from(chatMembers)
        .where(eq(chatMembers.roomId, roomId));

      const hub = getChatHub?.();
      if (hub && hydrated) {
        hub.io.to(`room:${roomId}`).emit("chat:message", hydrated);
        for (const m of allMembers) {
          hub.io.to(`user:${m.userId}`).emit("chat:room-updated", { roomId });
        }
      }

      if (pushService) {
        const offlineMemberIds = allMembers
          .map((m) => m.userId)
          .filter(
            (uid) => uid !== currentUser.id && !(hub?.isUserOnline(uid) ?? false)
          );

        if (offlineMemberIds.length > 0) {
          const preview = input.content
            ? input.content.slice(0, 80)
            : "사진·영상을 보냈습니다.";
          void pushService
            .sendToUsers(offlineMemberIds, "chat", {
              title: `${roomRow?.name ?? "가족 채팅"} · ${currentUser.nickname}`,
              body: preview,
              url: `/chat?room=${roomId}`,
              tag: `maru-chat-${roomId}`,
            })
            .catch(() => {});
        }
      }

      return reply.code(201).send({ message: hydrated });
    }
  );

  app.post<{ Params: { roomId: string } }>(
    "/api/chat/rooms/:roomId/read",
    { preHandler: requireAuth },
    async (request, reply) => {
      const { roomId } = request.params;
      const body = (request.body ?? {}) as { messageId?: string };
      const currentUser = request.currentUser!;

      let targetMessageId = body.messageId;
      if (!targetMessageId) {
        const [latest] = await db
          .select({ id: chatMessages.id })
          .from(chatMessages)
          .where(eq(chatMessages.roomId, roomId))
          .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
          .limit(1);
        targetMessageId = latest?.id;
      }

      if (targetMessageId) {
        const [updated] = await db
          .update(chatMembers)
          .set({ lastReadMessageId: targetMessageId })
          .where(
            and(
              eq(chatMembers.roomId, roomId),
              eq(chatMembers.userId, currentUser.id)
            )
          )
          .returning();

        if (!updated) {
          return reply.code(403).send({ message: "채팅방 멤버가 아닙니다." });
        }

        const hub = getChatHub?.();
        hub?.io
          .to(`user:${currentUser.id}`)
          .emit("chat:room-updated", { roomId });
      }

      return { ok: true };
    }
  );

  app.post<{ Params: { messageId: string } }>(
    "/api/chat/messages/:messageId/save-to-feed",
    { preHandler: requireAuth },
    async (request, reply) => {
      const input = SaveChatMediaToFeedSchema.parse(request.body ?? {});
      const currentUser = request.currentUser!;

      const [msg] = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.id, request.params.messageId))
        .limit(1);

      if (!msg || !msg.mediaId) {
        return reply
          .code(404)
          .send({ message: "피드에 저장할 사진·영상이 없습니다." });
      }

      const [membership] = await db
        .select()
        .from(chatMembers)
        .where(
          and(
            eq(chatMembers.roomId, msg.roomId),
            eq(chatMembers.userId, currentUser.id)
          )
        )
        .limit(1);

      if (!membership) {
        return reply.code(403).send({ message: "접근 권한이 없습니다." });
      }

      const [sourceMedia] = await db
        .select()
        .from(media)
        .where(eq(media.id, msg.mediaId))
        .limit(1);

      if (!sourceMedia) {
        return reply.code(404).send({ message: "원본 미디어를 찾을 수 없습니다." });
      }

      // Clone media files so chat and feed posts stay independent on deletion
      const newMediaId = randomUUID();
      const yearMonth = new Date().toISOString().slice(0, 7);
      const origExt = path.extname(sourceMedia.originalPath);
      const newOrigRel = path.posix.join(
        "originals",
        yearMonth,
        `${newMediaId}${origExt}`
      );
      const newOrigAbs = safeResolveMediaPath(env.MEDIA_ROOT, newOrigRel);
      await mkdir(path.dirname(newOrigAbs), { recursive: true });
      await copyFile(
        safeResolveMediaPath(env.MEDIA_ROOT, sourceMedia.originalPath),
        newOrigAbs
      );

      let newThumbRel: string | null = null;
      if (sourceMedia.thumbnailPath) {
        newThumbRel = path.posix.join("thumbnails", yearMonth, `${newMediaId}.webp`);
        const newThumbAbs = safeResolveMediaPath(env.MEDIA_ROOT, newThumbRel);
        await mkdir(path.dirname(newThumbAbs), { recursive: true });
        await copyFile(
          safeResolveMediaPath(env.MEDIA_ROOT, sourceMedia.thumbnailPath),
          newThumbAbs
        ).catch(() => {
          newThumbRel = null;
        });
      }

      let newProcRel: string | null = null;
      if (sourceMedia.processedPath) {
        newProcRel = path.posix.join("processed", yearMonth, `${newMediaId}.mp4`);
        const newProcAbs = safeResolveMediaPath(env.MEDIA_ROOT, newProcRel);
        await mkdir(path.dirname(newProcAbs), { recursive: true });
        await copyFile(
          safeResolveMediaPath(env.MEDIA_ROOT, sourceMedia.processedPath),
          newProcAbs
        ).catch(() => {
          newProcRel = null;
        });
      }

      const createdPost = await db.transaction(async (tx) => {
        const [post] = await tx
          .insert(posts)
          .values({
            authorId: currentUser.id,
            content: input.content ?? msg.content ?? "",
          })
          .returning();

        if (!post) throw new Error("Failed to create post from chat media");

        await tx.insert(media).values({
          id: newMediaId,
          postId: post.id,
          uploaderId: currentUser.id,
          type: sourceMedia.type,
          status: sourceMedia.status,
          originalPath: newOrigRel,
          thumbnailPath: newThumbRel,
          processedPath: newProcRel,
          mimeType: sourceMedia.mimeType,
          width: sourceMedia.width,
          height: sourceMedia.height,
          durationSeconds: sourceMedia.durationSeconds,
          takenAt: sourceMedia.takenAt,
          sizeBytes: sourceMedia.sizeBytes,
          sortOrder: 0,
        });

        return post;
      });

      return reply.code(201).send({ postId: createdPost.id });
    }
  );
}

