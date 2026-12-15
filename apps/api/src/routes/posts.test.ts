import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import argon2 from "argon2";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { buildApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import { createDb } from "../db/index.js";
import { users } from "../db/schema.js";
import { signAccessToken } from "../lib/jwt.js";
import { processMediaById } from "../workers/media-processor.js";

test("Feed, chunked upload, sharp thumbnail, comments, reactions, and albums lifecycle", async (t) => {
  const env = loadEnv();
  const testMediaRoot = path.resolve(process.cwd(), "data/test-media");
  const testEnv = { ...env, MEDIA_ROOT: testMediaRoot };

  const { db, pool } = createDb(env.DATABASE_URL);
  const queuedMediaIds: string[] = [];
  const app = await buildApp({
    env: testEnv,
    db,
    enqueueMedia: async (id) => {
      queuedMediaIds.push(id);
    },
  });

  t.after(async () => {
    await app.close();
    await pool.end();
    await rm(testMediaRoot, { recursive: true, force: true });
  });

  const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const passwordHash = await argon2.hash("1234");
  const [testUser] = await db
    .insert(users)
    .values({
      name: "테스트유저",
      nickname: `test-feed-${uniqueSuffix}`,
      role: "admin",
      passwordHash,
      isActive: true,
    })
    .returning();

  assert.ok(testUser);
  const accessCookie = signAccessToken(
    { sub: testUser.id, role: "admin" },
    env.JWT_ACCESS_SECRET,
    300
  );

  try {
    // 1. Generate a valid JPEG image buffer and upload in 2 chunks
    const imgBuf = await sharp({
      create: {
        width: 120,
        height: 80,
        channels: 3,
        background: { r: 184, g: 74, b: 36 },
      },
    })
      .jpeg()
      .toBuffer();

    const mid = Math.floor(imgBuf.length / 2);
    const chunk0 = imgBuf.subarray(0, mid);
    const chunk1 = imgBuf.subarray(mid);

    const initRes = await app.inject({
      method: "POST",
      url: "/api/media/upload/init",
      cookies: { maru_access: accessCookie },
      payload: {
        fileName: "family-photo.jpg",
        mimeType: "image/jpeg",
        sizeBytes: imgBuf.length,
        totalChunks: 2,
      },
    });
    assert.equal(initRes.statusCode, 201);
    const { uploadId } = initRes.json() as { uploadId: string };

    const c0Res = await app.inject({
      method: "PUT",
      url: `/api/media/upload/${uploadId}/chunk?index=0`,
      cookies: { maru_access: accessCookie },
      headers: { "content-type": "application/octet-stream" },
      payload: chunk0,
    });
    assert.equal(c0Res.statusCode, 200);

    const c1Res = await app.inject({
      method: "PUT",
      url: `/api/media/upload/${uploadId}/chunk?index=1`,
      cookies: { maru_access: accessCookie },
      headers: { "content-type": "application/octet-stream" },
      payload: chunk1,
    });
    assert.equal(c1Res.statusCode, 200);

    const completeRes = await app.inject({
      method: "POST",
      url: `/api/media/upload/${uploadId}/complete`,
      cookies: { maru_access: accessCookie },
    });
    assert.equal(completeRes.statusCode, 201);
    const { media: uploadedMedia } = completeRes.json() as {
      media: { id: string; status: string };
    };
    assert.equal(queuedMediaIds[0], uploadedMedia.id);

    // 2. Process image with sharp worker
    await processMediaById({ db, mediaRoot: testMediaRoot }, uploadedMedia.id);

    const mediaCheck = await app.inject({
      method: "GET",
      url: `/api/media/${uploadedMedia.id}`,
      cookies: { maru_access: accessCookie },
    });
    assert.equal(mediaCheck.statusCode, 200);
    const processed = (mediaCheck.json() as {
      media: { status: string; width: number; height: number };
    }).media;
    assert.equal(processed.status, "ready");
    assert.equal(processed.width, 120);
    assert.equal(processed.height, 80);

    // 3. Unauthenticated media access is blocked
    const unauthThumb = await app.inject({
      method: "GET",
      url: `/api/media/${uploadedMedia.id}/thumbnail`,
    });
    assert.equal(unauthThumb.statusCode, 401);

    // Authenticated thumbnail + Range stream + original download
    const thumbRes = await app.inject({
      method: "GET",
      url: `/api/media/${uploadedMedia.id}/thumbnail`,
      cookies: { maru_access: accessCookie },
    });
    assert.equal(thumbRes.statusCode, 200);
    assert.equal(thumbRes.headers["content-type"], "image/webp");

    const rangeRes = await app.inject({
      method: "GET",
      url: `/api/media/${uploadedMedia.id}/stream`,
      cookies: { maru_access: accessCookie },
      headers: { range: "bytes=0-9" },
    });
    assert.equal(rangeRes.statusCode, 206);
    assert.equal(rangeRes.rawPayload.length, 10);

    const origRes = await app.inject({
      method: "GET",
      url: `/api/media/${uploadedMedia.id}/original`,
      cookies: { maru_access: accessCookie },
    });
    assert.equal(origRes.statusCode, 200);
    assert.equal(origRes.rawPayload.length, imgBuf.length);

    // 4. Create post with uploaded media, pin, react, comment + reply
    const postRes = await app.inject({
      method: "POST",
      url: "/api/posts",
      cookies: { maru_access: accessCookie },
      payload: {
        content: "주말 가족 나들이 사진입니다",
        mediaIds: [uploadedMedia.id],
      },
    });
    assert.equal(postRes.statusCode, 201);
    const { post } = postRes.json() as { post: { id: string; media: unknown[] } };
    assert.equal(post.media.length, 1);

    const pinRes = await app.inject({
      method: "PATCH",
      url: `/api/posts/${post.id}/pin`,
      cookies: { maru_access: accessCookie },
      payload: { isPinned: true },
    });
    assert.equal(pinRes.statusCode, 200);

    const reactRes = await app.inject({
      method: "POST",
      url: `/api/posts/${post.id}/reactions`,
      cookies: { maru_access: accessCookie },
      payload: { emoji: "heart" },
    });
    assert.equal(reactRes.statusCode, 200);
    assert.equal(
      (reactRes.json() as { reactions: Array<{ emoji: string; count: number }> })
        .reactions[0]?.count,
      1
    );

    const cRes = await app.inject({
      method: "POST",
      url: `/api/posts/${post.id}/comments`,
      cookies: { maru_access: accessCookie },
      payload: { content: "정말 잘 나왔네요!" },
    });
    assert.equal(cRes.statusCode, 201);
    const parentCommentId = (cRes.json() as { comment: { id: string } }).comment.id;

    const replyRes = await app.inject({
      method: "POST",
      url: `/api/posts/${post.id}/comments`,
      cookies: { maru_access: accessCookie },
      payload: { content: "고마워요!", parentId: parentCommentId },
    });
    assert.equal(replyRes.statusCode, 201);

    // 5. Query feed and albums scoped to testUser
    const feedRes = await app.inject({
      method: "GET",
      url: `/api/posts?authorId=${testUser.id}`,
      cookies: { maru_access: accessCookie },
    });
    assert.equal(feedRes.statusCode, 200);
    const feedBody = feedRes.json() as {
      posts: Array<{ isPinned: boolean; commentCount: number }>;
    };
    assert.equal(feedBody.posts.length, 1);
    assert.equal(feedBody.posts[0]?.isPinned, true);
    assert.equal(feedBody.posts[0]?.commentCount, 2);

    const albumRes = await app.inject({
      method: "GET",
      url: `/api/albums?authorId=${testUser.id}`,
      cookies: { maru_access: accessCookie },
    });
    assert.equal(albumRes.statusCode, 200);
    const albumBody = albumRes.json() as {
      items: unknown[];
      periods: Array<{ count: number }>;
    };
    assert.equal(albumBody.items.length, 1);
    assert.equal(albumBody.periods[0]?.count, 1);

    // 6. Delete post cleans up media
    const delRes = await app.inject({
      method: "DELETE",
      url: `/api/posts/${post.id}`,
      cookies: { maru_access: accessCookie },
    });
    assert.equal(delRes.statusCode, 200);
  } finally {
    await db.delete(users).where(eq(users.id, testUser.id));
  }
});
