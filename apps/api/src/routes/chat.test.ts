import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import argon2 from "argon2";
import { eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { buildApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import { createDb } from "../db/index.js";
import { chatRooms, posts, users } from "../db/schema.js";
import { signAccessToken } from "../lib/jwt.js";
import { parseCookieHeader } from "../lib/socket.js";
import type { PushService } from "../services/push.js";
import { processMediaById } from "../workers/media-processor.js";

test("parseCookieHeader parses cookie pairs safely", () => {
  const parsed = parseCookieHeader("maru_access=abc%3D123; maru_refresh=xyz");
  assert.equal(parsed.maru_access, "abc=123");
  assert.equal(parsed.maru_refresh, "xyz");
});

test("Chat rooms, unread counts, media message, offline push trigger, and save-to-feed", async (t) => {
  const env = loadEnv();
  const testMediaRoot = path.resolve(process.cwd(), "data/test-chat-media");
  const testEnv = { ...env, MEDIA_ROOT: testMediaRoot };

  const { db, pool } = createDb(env.DATABASE_URL);
  const pushedCalls: Array<{ userIds: string[]; category: string; title: string }> =
    [];

  const mockPushService: PushService = {
    configured: true,
    vapidPublicKey: "mock-key",
    async sendToUsers(userIds, category, payload) {
      pushedCalls.push({ userIds, category, title: payload.title });
    },
    async notifyAllExcept() {},
    async sendUpcomingEventReminders() {},
  };

  const app = await buildApp({
    env: testEnv,
    db,
    pushService: mockPushService,
  });

  t.after(async () => {
    await app.close();
    await pool.end();
    await rm(testMediaRoot, { recursive: true, force: true });
  });

  const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const passwordHash = await argon2.hash("1234");
  const [userA, userB] = await db
    .insert(users)
    .values([
      {
        name: "채팅테스터A",
        nickname: `test-chat-a-${uniqueSuffix}`,
        role: "member",
        passwordHash,
        isActive: true,
      },
      {
        name: "채팅테스터B",
        nickname: `test-chat-b-${uniqueSuffix}`,
        role: "member",
        passwordHash,
        isActive: true,
      },
    ])
    .returning();

  assert.ok(userA && userB);

  const cookieA = signAccessToken(
    { sub: userA.id, role: "member" },
    env.JWT_ACCESS_SECRET,
    300
  );
  const cookieB = signAccessToken(
    { sub: userB.id, role: "member" },
    env.JWT_ACCESS_SECRET,
    300
  );

  let createdRoomId: string | null = null;
  let createdPostId: string | null = null;

  try {
    // 1. Create a group room between A and B
    const roomRes = await app.inject({
      method: "POST",
      url: "/api/chat/rooms",
      cookies: { maru_access: cookieA },
      payload: {
        name: "테스트 여행방",
        memberIds: [userB.id],
      },
    });
    assert.equal(roomRes.statusCode, 201);
    const room = (roomRes.json() as { room: { id: string; memberCount: number } })
      .room;
    createdRoomId = room.id;
    assert.equal(room.memberCount, 2);

    // 2. User A uploads a photo and sends text + photo messages
    const imgBuf = await sharp({
      create: {
        width: 80,
        height: 80,
        channels: 3,
        background: { r: 246, g: 243, b: 236 },
      },
    })
      .jpeg()
      .toBuffer();

    const initRes = await app.inject({
      method: "POST",
      url: "/api/media/upload/init",
      cookies: { maru_access: cookieA },
      payload: {
        fileName: "chat-pic.jpg",
        mimeType: "image/jpeg",
        sizeBytes: imgBuf.length,
        totalChunks: 1,
      },
    });
    assert.equal(initRes.statusCode, 201);
    const { uploadId } = initRes.json() as { uploadId: string };

    await app.inject({
      method: "PUT",
      url: `/api/media/upload/${uploadId}/chunk?index=0`,
      cookies: { maru_access: cookieA },
      headers: { "content-type": "application/octet-stream" },
      payload: imgBuf,
    });

    const completeRes = await app.inject({
      method: "POST",
      url: `/api/media/upload/${uploadId}/complete`,
      cookies: { maru_access: cookieA },
    });
    const chatMediaId = (completeRes.json() as { media: { id: string } }).media.id;
    await processMediaById({ db, mediaRoot: testMediaRoot }, chatMediaId);

    const msg1Res = await app.inject({
      method: "POST",
      url: `/api/chat/rooms/${createdRoomId}/messages`,
      cookies: { maru_access: cookieA },
      payload: { content: "안녕하세요!" },
    });
    assert.equal(msg1Res.statusCode, 201);

    const msg2Res = await app.inject({
      method: "POST",
      url: `/api/chat/rooms/${createdRoomId}/messages`,
      cookies: { maru_access: cookieA },
      payload: { content: "사진 보내요", mediaId: chatMediaId },
    });
    assert.equal(msg2Res.statusCode, 201);
    const msg2Id = (msg2Res.json() as { message: { id: string } }).message.id;

    // Offline push triggered for userB
    assert.ok(pushedCalls.some((c) => c.userIds.includes(userB.id) && c.category === "chat"));

    // 3. User B checks rooms -> sees unreadCount = 2 in the group room
    const listBRes = await app.inject({
      method: "GET",
      url: "/api/chat/rooms",
      cookies: { maru_access: cookieB },
    });
    assert.equal(listBRes.statusCode, 200);
    const roomsB = (listBRes.json() as {
      rooms: Array<{ id: string; unreadCount: number }>;
    }).rooms;
    const groupB = roomsB.find((r) => r.id === createdRoomId);
    assert.ok(groupB);
    assert.equal(groupB.unreadCount, 2);

    // 4. User B marks room read -> unreadCount becomes 0
    const readRes = await app.inject({
      method: "POST",
      url: `/api/chat/rooms/${createdRoomId}/read`,
      cookies: { maru_access: cookieB },
      payload: { messageId: msg2Id },
    });
    assert.equal(readRes.statusCode, 200);

    const listBResAfter = await app.inject({
      method: "GET",
      url: "/api/chat/rooms",
      cookies: { maru_access: cookieB },
    });
    const groupBAfter = (
      listBResAfter.json() as { rooms: Array<{ id: string; unreadCount: number }> }
    ).rooms.find((r) => r.id === createdRoomId);
    assert.equal(groupBAfter?.unreadCount, 0);

    // 5. User B saves chat photo to feed & albums
    const saveRes = await app.inject({
      method: "POST",
      url: `/api/chat/messages/${msg2Id}/save-to-feed`,
      cookies: { maru_access: cookieB },
      payload: { content: "채팅에서 옮긴 추억" },
    });
    assert.equal(saveRes.statusCode, 201);
    createdPostId = (saveRes.json() as { postId: string }).postId;

    const feedCheck = await app.inject({
      method: "GET",
      url: `/api/posts?authorId=${userB.id}`,
      cookies: { maru_access: cookieB },
    });
    assert.equal(feedCheck.statusCode, 200);
    const feedPosts = (feedCheck.json() as { posts: Array<{ id: string; media: unknown[] }> }).posts;
    assert.equal(feedPosts.length, 1);
    assert.equal(feedPosts[0]?.media.length, 1);
  } finally {
    if (createdPostId) {
      await db.delete(posts).where(eq(posts.id, createdPostId));
    }
    if (createdRoomId) {
      await db.delete(chatRooms).where(eq(chatRooms.id, createdRoomId));
    }
    await db.delete(users).where(inArray(users.id, [userA.id, userB.id]));
  }
});

