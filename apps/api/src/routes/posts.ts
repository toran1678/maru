import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import {
  CreateCommentSchema,
  CreatePostSchema,
  PinPostSchema,
  REACTION_KEYS,
  ToggleReactionSchema,
  UpdatePostSchema,
  type AlbumPeriodSummary,
  type AlbumsResponse,
  type CommentItem,
  type FamilyAuthorItem,
  type FeedResponse,
  type PostItem,
  type ReactionKey,
  type ReactionSummary,
} from "@maru/shared";
import type { AppEnv } from "../config/env.js";
import type { Database } from "../db/index.js";
import { comments, media, posts, reactions, users } from "../db/schema.js";
import { createAuthGuards } from "../lib/auth-middleware.js";
import { deleteMediaFilesForRows, serializeMediaItem } from "../lib/media-files.js";
import type { PushService } from "../services/push.js";

function getKstMonthRange(year: number, month?: number) {
  if (month !== undefined) {
    const start = new Date(
      `${year}-${String(month).padStart(2, "0")}-01T00:00:00+09:00`
    );
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    const end = new Date(
      `${nextYear}-${String(nextMonth).padStart(2, "0")}-01T00:00:00+09:00`
    );
    return { start, end };
  }

  return {
    start: new Date(`${year}-01-01T00:00:00+09:00`),
    end: new Date(`${year + 1}-01-01T00:00:00+09:00`),
  };
}

function summarizeReactions(
  rows: Array<{ userId: string; emoji: string }>,
  currentUserId: string
): ReactionSummary[] {
  const counts = new Map<string, number>();
  const mine = new Set<string>();

  for (const r of rows) {
    counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1);
    if (r.userId === currentUserId) {
      mine.add(r.emoji);
    }
  }

  return REACTION_KEYS.map((key) => ({
    emoji: key,
    count: counts.get(key) ?? 0,
    reactedByMe: mine.has(key),
  })).filter((r) => r.count > 0);
}

async function hydratePosts(
  db: Database,
  postRows: Array<typeof posts.$inferSelect>,
  currentUserId: string
): Promise<PostItem[]> {
  if (postRows.length === 0) return [];

  const postIds = postRows.map((p) => p.id);
  const authorIds = Array.from(new Set(postRows.map((p) => p.authorId)));

  const [authorRows, mediaRows, reactionRows, commentCountRows] =
    await Promise.all([
      db
        .select({
          id: users.id,
          name: users.name,
          nickname: users.nickname,
          avatarUrl: users.avatarUrl,
          role: users.role,
        })
        .from(users)
        .where(inArray(users.id, authorIds)),
      db
        .select()
        .from(media)
        .where(inArray(media.postId, postIds))
        .orderBy(asc(media.sortOrder), asc(media.createdAt)),
      db
        .select({
          postId: reactions.postId,
          userId: reactions.userId,
          emoji: reactions.emoji,
        })
        .from(reactions)
        .where(inArray(reactions.postId, postIds)),
      db
        .select({
          postId: comments.postId,
          total: count(),
        })
        .from(comments)
        .where(inArray(comments.postId, postIds))
        .groupBy(comments.postId),
    ]);

  const authorMap = new Map<string, FamilyAuthorItem>(
    authorRows.map((a) => [a.id, a])
  );

  const mediaByPost = new Map<string, ReturnType<typeof serializeMediaItem>[]>();
  for (const m of mediaRows) {
    if (!m.postId) continue;
    const list = mediaByPost.get(m.postId) ?? [];
    list.push(serializeMediaItem(m));
    mediaByPost.set(m.postId, list);
  }

  const reactionsByPost = new Map<string, Array<{ userId: string; emoji: string }>>();
  for (const r of reactionRows) {
    const list = reactionsByPost.get(r.postId) ?? [];
    list.push({ userId: r.userId, emoji: r.emoji });
    reactionsByPost.set(r.postId, list);
  }

  const commentCountMap = new Map<string, number>();
  for (const c of commentCountRows) {
    commentCountMap.set(c.postId, Number(c.total));
  }

  return postRows.map((p) => ({
    id: p.id,
    content: p.content,
    isPinned: p.isPinned,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    author: authorMap.get(p.authorId) ?? {
      id: p.authorId,
      name: "알 수 없음",
      nickname: "탈퇴한 가족",
      avatarUrl: null,
      role: "member",
    },
    media: mediaByPost.get(p.id) ?? [],
    reactions: summarizeReactions(
      reactionsByPost.get(p.id) ?? [],
      currentUserId
    ),
    commentCount: commentCountMap.get(p.id) ?? 0,
  }));
}

export async function registerPostRoutes(
  app: FastifyInstance,
  deps: { env: AppEnv; db: Database; pushService?: PushService }
) {
  const { env, db, pushService } = deps;
  const { requireAuth, requireAdmin } = createAuthGuards(deps);

  app.get<{ Reply: { members: FamilyAuthorItem[] } }>(
    "/api/family/members",
    { preHandler: requireAuth },
    async () => {
      const rows = await db
        .select({
          id: users.id,
          name: users.name,
          nickname: users.nickname,
          avatarUrl: users.avatarUrl,
          role: users.role,
        })
        .from(users)
        .where(eq(users.isActive, true))
        .orderBy(asc(users.createdAt));

      return { members: rows };
    }
  );

  app.get<{
    Querystring: {
      cursor?: string;
      limit?: string;
      authorId?: string;
      year?: string;
      month?: string;
    };
    Reply: FeedResponse;
  }>("/api/posts", { preHandler: requireAuth }, async (request) => {
    const limit = Math.min(
      30,
      Math.max(1, Number.parseInt(request.query.limit ?? "10", 10) || 10)
    );

    const conditions = [];

    if (request.query.authorId) {
      conditions.push(eq(posts.authorId, request.query.authorId));
    }

    if (request.query.year) {
      const year = Number.parseInt(request.query.year, 10);
      const month = request.query.month
        ? Number.parseInt(request.query.month, 10)
        : undefined;
      if (!Number.isNaN(year) && (month === undefined || (!Number.isNaN(month) && month >= 1 && month <= 12))) {
        const { start, end } = getKstMonthRange(year, month);
        conditions.push(gte(posts.createdAt, start));
        conditions.push(lt(posts.createdAt, end));
      }
    }

    if (request.query.cursor) {
      const [pinnedFlag, isoStr, cursorId] = request.query.cursor.split("|");
      const cursorDate = isoStr ? new Date(isoStr) : null;
      if (cursorDate && !Number.isNaN(cursorDate.getTime()) && cursorId) {
        if (pinnedFlag === "1") {
          conditions.push(
            or(
              and(
                eq(posts.isPinned, true),
                or(
                  lt(posts.createdAt, cursorDate),
                  and(eq(posts.createdAt, cursorDate), lt(posts.id, cursorId))
                )
              ),
              eq(posts.isPinned, false)
            )
          );
        } else {
          conditions.push(
            and(
              eq(posts.isPinned, false),
              or(
                lt(posts.createdAt, cursorDate),
                and(eq(posts.createdAt, cursorDate), lt(posts.id, cursorId))
              )
            )
          );
        }
      }
    }

    const rows = await db
      .select()
      .from(posts)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(posts.isPinned), desc(posts.createdAt), desc(posts.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const last = sliced[sliced.length - 1];
    const nextCursor =
      hasMore && last
        ? `${last.isPinned ? 1 : 0}|${last.createdAt.toISOString()}|${last.id}`
        : null;

    const hydrated = await hydratePosts(db, sliced, request.currentUser!.id);
    return { posts: hydrated, nextCursor };
  });

  app.post("/api/posts", { preHandler: requireAuth }, async (request, reply) => {
    const input = CreatePostSchema.parse(request.body);
    const currentUser = request.currentUser!;

    const createdPost = await db.transaction(async (tx) => {
      const [post] = await tx
        .insert(posts)
        .values({
          authorId: currentUser.id,
          content: input.content,
        })
        .returning();

      if (!post) {
        throw new Error("Failed to create post");
      }

      if (input.mediaIds.length > 0) {
        for (let i = 0; i < input.mediaIds.length; i++) {
          const mediaId = input.mediaIds[i]!;
          await tx
            .update(media)
            .set({ postId: post.id, sortOrder: i })
            .where(
              and(
                eq(media.id, mediaId),
                eq(media.uploaderId, currentUser.id),
                isNull(media.postId)
              )
            );
        }
      }

      return post;
    });

    const [hydrated] = await hydratePosts(db, [createdPost], currentUser.id);
    if (pushService) {
      const preview = input.content
        ? input.content.slice(0, 60)
        : `사진·영상 ${input.mediaIds.length}개`;
      void pushService
        .notifyAllExcept(currentUser.id, "posts", {
          title: `${currentUser.nickname}님이 새 소식을 올렸어요`,
          body: preview,
          url: "/feed",
          tag: `maru-post-${createdPost.id}`,
        })
        .catch(() => {});
    }
    return reply.code(201).send({ post: hydrated });
  });

  app.patch<{ Params: { id: string } }>(
    "/api/posts/:id",
    { preHandler: requireAuth },
    async (request, reply) => {
      const input = UpdatePostSchema.parse(request.body);
      const [existing] = await db
        .select()
        .from(posts)
        .where(eq(posts.id, request.params.id))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({ message: "게시글을 찾을 수 없습니다." });
      }
      if (existing.authorId !== request.currentUser!.id) {
        return reply.code(403).send({ message: "본인 게시글만 수정할 수 있습니다." });
      }

      const [updated] = await db
        .update(posts)
        .set({ content: input.content, updatedAt: new Date() })
        .where(eq(posts.id, existing.id))
        .returning();

      const [hydrated] = await hydratePosts(db, [updated!], request.currentUser!.id);
      return { post: hydrated };
    }
  );

  app.patch<{ Params: { id: string } }>(
    "/api/posts/:id/pin",
    { preHandler: requireAdmin },
    async (request, reply) => {
      const input = PinPostSchema.parse(request.body);
      const [updated] = await db
        .update(posts)
        .set({ isPinned: input.isPinned, updatedAt: new Date() })
        .where(eq(posts.id, request.params.id))
        .returning();

      if (!updated) {
        return reply.code(404).send({ message: "게시글을 찾을 수 없습니다." });
      }

      const [hydrated] = await hydratePosts(db, [updated], request.currentUser!.id);
      return { post: hydrated };
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/api/posts/:id",
    { preHandler: requireAuth },
    async (request, reply) => {
      const [existing] = await db
        .select()
        .from(posts)
        .where(eq(posts.id, request.params.id))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({ message: "게시글을 찾을 수 없습니다." });
      }

      const currentUser = request.currentUser!;
      if (existing.authorId !== currentUser.id && currentUser.role !== "admin") {
        return reply.code(403).send({ message: "삭제 권한이 없습니다." });
      }

      const attachedMedia = await db
        .select({
          originalPath: media.originalPath,
          thumbnailPath: media.thumbnailPath,
          processedPath: media.processedPath,
        })
        .from(media)
        .where(eq(media.postId, existing.id));

      await db.delete(posts).where(eq(posts.id, existing.id));
      await deleteMediaFilesForRows(env.MEDIA_ROOT, attachedMedia);

      return { ok: true };
    }
  );

  app.get<{ Params: { id: string }; Reply: { comments: CommentItem[] } }>(
    "/api/posts/:id/comments",
    { preHandler: requireAuth },
    async (request) => {
      const rows = await db
        .select({
          comment: comments,
          author: {
            id: users.id,
            name: users.name,
            nickname: users.nickname,
            avatarUrl: users.avatarUrl,
            role: users.role,
          },
        })
        .from(comments)
        .innerJoin(users, eq(comments.authorId, users.id))
        .where(eq(comments.postId, request.params.id))
        .orderBy(asc(comments.createdAt));

      return {
        comments: rows.map((r) => ({
          id: r.comment.id,
          postId: r.comment.postId,
          parentId: r.comment.parentId,
          content: r.comment.content,
          createdAt: r.comment.createdAt.toISOString(),
          updatedAt: r.comment.updatedAt.toISOString(),
          author: r.author,
        })),
      };
    }
  );

  app.post<{ Params: { id: string } }>(
    "/api/posts/:id/comments",
    { preHandler: requireAuth },
    async (request, reply) => {
      const input = CreateCommentSchema.parse(request.body);
      const postId = request.params.id;
      const currentUser = request.currentUser!;

      const [postRow] = await db
        .select({ id: posts.id, authorId: posts.authorId })
        .from(posts)
        .where(eq(posts.id, postId))
        .limit(1);

      if (!postRow) {
        return reply.code(404).send({ message: "게시글을 찾을 수 없습니다." });
      }

      let resolvedParentId: string | null = null;
      let parentAuthorId: string | null = null;
      if (input.parentId) {
        const [parentComment] = await db
          .select()
          .from(comments)
          .where(and(eq(comments.id, input.parentId), eq(comments.postId, postId)))
          .limit(1);
        if (!parentComment) {
          return reply.code(400).send({ message: "상위 댓글을 찾을 수 없습니다." });
        }
        // Keep threads 1-level deep
        resolvedParentId = parentComment.parentId ?? parentComment.id;
        parentAuthorId = parentComment.authorId;
      }

      const [created] = await db
        .insert(comments)
        .values({
          postId,
          authorId: currentUser.id,
          parentId: resolvedParentId,
          content: input.content,
        })
        .returning();

      const item: CommentItem = {
        id: created!.id,
        postId: created!.postId,
        parentId: created!.parentId,
        content: created!.content,
        createdAt: created!.createdAt.toISOString(),
        updatedAt: created!.updatedAt.toISOString(),
        author: {
          id: currentUser.id,
          name: currentUser.name,
          nickname: currentUser.nickname,
          avatarUrl: currentUser.avatarUrl,
          role: currentUser.role,
        },
      };

      if (pushService) {
        const targets = new Set<string>();
        if (postRow.authorId !== currentUser.id) targets.add(postRow.authorId);
        if (parentAuthorId && parentAuthorId !== currentUser.id) {
          targets.add(parentAuthorId);
        }
        if (targets.size > 0) {
          void pushService
            .sendToUsers(Array.from(targets), "comments", {
              title: `${currentUser.nickname}님이 댓글을 남겼어요`,
              body: input.content.slice(0, 80),
              url: "/feed",
              tag: `maru-comment-${postId}`,
            })
            .catch(() => {});
        }
      }

      return reply.code(201).send({ comment: item });
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/api/comments/:id",
    { preHandler: requireAuth },
    async (request, reply) => {
      const [existing] = await db
        .select()
        .from(comments)
        .where(eq(comments.id, request.params.id))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({ message: "댓글을 찾을 수 없습니다." });
      }

      const currentUser = request.currentUser!;
      if (existing.authorId !== currentUser.id && currentUser.role !== "admin") {
        return reply.code(403).send({ message: "삭제 권한이 없습니다." });
      }

      await db.delete(comments).where(eq(comments.id, existing.id));
      return { ok: true };
    }
  );

  app.post<{ Params: { id: string } }>(
    "/api/posts/:id/reactions",
    { preHandler: requireAuth },
    async (request, reply) => {
      const input = ToggleReactionSchema.parse(request.body);
      const postId = request.params.id;
      const currentUser = request.currentUser!;

      const [postRow] = await db
        .select({ id: posts.id, authorId: posts.authorId })
        .from(posts)
        .where(eq(posts.id, postId))
        .limit(1);

      if (!postRow) {
        return reply.code(404).send({ message: "게시글을 찾을 수 없습니다." });
      }

      const [existing] = await db
        .select()
        .from(reactions)
        .where(
          and(
            eq(reactions.postId, postId),
            eq(reactions.userId, currentUser.id),
            eq(reactions.emoji, input.emoji)
          )
        )
        .limit(1);

      if (existing) {
        await db.delete(reactions).where(eq(reactions.id, existing.id));
      } else {
        await db.insert(reactions).values({
          postId,
          userId: currentUser.id,
          emoji: input.emoji as ReactionKey,
        });

        if (pushService && postRow.authorId !== currentUser.id) {
          void pushService
            .sendToUsers([postRow.authorId], "comments", {
              title: `${currentUser.nickname}님이 공감을 눌렀어요`,
              body: "가족 피드에서 확인해 보세요.",
              url: "/feed",
              tag: `maru-reaction-${postId}`,
            })
            .catch(() => {});
        }
      }

      const updatedRows = await db
        .select({ userId: reactions.userId, emoji: reactions.emoji })
        .from(reactions)
        .where(eq(reactions.postId, postId));

      return {
        reactions: summarizeReactions(updatedRows, currentUser.id),
      };
    }
  );

  app.get<{
    Querystring: {
      year?: string;
      month?: string;
      authorId?: string;
      cursor?: string;
      limit?: string;
    };
    Reply: AlbumsResponse;
  }>("/api/albums", { preHandler: requireAuth }, async (request) => {
    const limit = Math.min(
      60,
      Math.max(1, Number.parseInt(request.query.limit ?? "30", 10) || 30)
    );

    const effectiveDate = sql<Date>`COALESCE(${media.takenAt}, ${media.createdAt})`;
    const conditions = [isNotNull(media.postId)];

    if (request.query.authorId) {
      conditions.push(eq(media.uploaderId, request.query.authorId));
    }

    if (request.query.year) {
      const year = Number.parseInt(request.query.year, 10);
      const month = request.query.month
        ? Number.parseInt(request.query.month, 10)
        : undefined;
      if (!Number.isNaN(year) && (month === undefined || (!Number.isNaN(month) && month >= 1 && month <= 12))) {
        const { start, end } = getKstMonthRange(year, month);
        conditions.push(sql`${effectiveDate} >= ${start}`);
        conditions.push(sql`${effectiveDate} < ${end}`);
      }
    }

    if (request.query.cursor) {
      const [isoStr, cursorId] = request.query.cursor.split("|");
      const cursorDate = isoStr ? new Date(isoStr) : null;
      if (cursorDate && !Number.isNaN(cursorDate.getTime()) && cursorId) {
        conditions.push(
          or(
            sql`${effectiveDate} < ${cursorDate}`,
            and(sql`${effectiveDate} = ${cursorDate}`, lt(media.id, cursorId))
          )!
        );
      }
    }

    const kstYearExpr = sql<number>`EXTRACT(YEAR FROM timezone('Asia/Seoul', COALESCE(${media.takenAt}, ${media.createdAt})))::int`;
    const kstMonthExpr = sql<number>`EXTRACT(MONTH FROM timezone('Asia/Seoul', COALESCE(${media.takenAt}, ${media.createdAt})))::int`;

    const periodConditions = [isNotNull(media.postId)];
    if (request.query.authorId) {
      periodConditions.push(eq(media.uploaderId, request.query.authorId));
    }

    const [rows, periodRows] = await Promise.all([
      db
        .select()
        .from(media)
        .where(and(...conditions))
        .orderBy(desc(effectiveDate), desc(media.id))
        .limit(limit + 1),
      db
        .select({
          year: kstYearExpr,
          month: kstMonthExpr,
          count: count(),
        })
        .from(media)
        .where(and(...periodConditions))
        .groupBy(kstYearExpr, kstMonthExpr)
        .orderBy(desc(kstYearExpr), desc(kstMonthExpr)),
    ]);

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const last = sliced[sliced.length - 1];
    const lastDate = last ? (last.takenAt ?? last.createdAt) : null;
    const nextCursor =
      hasMore && last && lastDate
        ? `${lastDate.toISOString()}|${last.id}`
        : null;

    const periods: AlbumPeriodSummary[] = periodRows.map((p) => ({
      year: Number(p.year),
      month: Number(p.month),
      count: Number(p.count),
    }));

    return {
      items: sliced.map(serializeMediaItem),
      nextCursor,
      periods,
    };
  });
}

