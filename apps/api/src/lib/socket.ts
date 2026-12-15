import { and, eq, gt, isNull } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import type { Server as SocketIOServer, Socket } from "socket.io";
import type { AppEnv } from "../config/env.js";
import type { Database } from "../db/index.js";
import { chatMembers, refreshTokens, users } from "../db/schema.js";
import type { UserRow } from "./auth-middleware.js";
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from "./cookies.js";
import { sha256Hex, verifyAccessToken } from "./jwt.js";

export function parseCookieHeader(header?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

async function authenticateSocketUser(
  deps: { env: AppEnv; db: Database },
  cookieHeader?: string
): Promise<UserRow | null> {
  const cookies = parseCookieHeader(cookieHeader);
  const accessToken = cookies[ACCESS_COOKIE_NAME];

  if (accessToken) {
    const payload = verifyAccessToken(accessToken, deps.env.JWT_ACCESS_SECRET);
    if (payload) {
      const [user] = await deps.db
        .select()
        .from(users)
        .where(eq(users.id, payload.sub))
        .limit(1);
      if (user && user.isActive) return user;
    }
  }

  const refreshToken = cookies[REFRESH_COOKIE_NAME];
  if (refreshToken) {
    const tokenHash = sha256Hex(refreshToken);
    const [tokenRow] = await deps.db
      .select()
      .from(refreshTokens)
      .where(
        and(
          eq(refreshTokens.tokenHash, tokenHash),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, new Date())
        )
      )
      .limit(1);

    if (tokenRow) {
      const [user] = await deps.db
        .select()
        .from(users)
        .where(eq(users.id, tokenRow.userId))
        .limit(1);
      if (user && user.isActive) return user;
    }
  }

  return null;
}

export interface ChatRealtimeHub {
  io: SocketIOServer;
  isUserOnline: (userId: string) => boolean;
}

export function setupSocketServer(
  io: SocketIOServer,
  deps: { env: AppEnv; db: Database; logger?: FastifyBaseLogger }
): ChatRealtimeHub {
  const onlineSocketsByUser = new Map<string, Set<string>>();

  io.use(async (socket, next) => {
    try {
      const user = await authenticateSocketUser(
        deps,
        socket.handshake.headers.cookie
      );
      if (!user) {
        return next(new Error("UNAUTHORIZED"));
      }
      (socket.data as { user: UserRow }).user = user;
      return next();
    } catch {
      return next(new Error("UNAUTHORIZED"));
    }
  });

  io.on("connection", async (socket: Socket) => {
    const user = (socket.data as { user: UserRow }).user;
    let set = onlineSocketsByUser.get(user.id);
    if (!set) {
      set = new Set();
      onlineSocketsByUser.set(user.id, set);
    }
    set.add(socket.id);

    await socket.join(`user:${user.id}`);

    const memberships = await deps.db
      .select({ roomId: chatMembers.roomId })
      .from(chatMembers)
      .where(eq(chatMembers.userId, user.id));

    for (const m of memberships) {
      await socket.join(`room:${m.roomId}`);
    }

    socket.on("chat:join", async (roomId: unknown) => {
      if (typeof roomId !== "string") return;
      const [membership] = await deps.db
        .select()
        .from(chatMembers)
        .where(
          and(
            eq(chatMembers.roomId, roomId),
            eq(chatMembers.userId, user.id)
          )
        )
        .limit(1);
      if (membership) {
        await socket.join(`room:${roomId}`);
      }
    });

    socket.on("disconnect", () => {
      const userSet = onlineSocketsByUser.get(user.id);
      if (!userSet) return;
      userSet.delete(socket.id);
      if (userSet.size === 0) {
        onlineSocketsByUser.delete(user.id);
      }
    });
  });

  return {
    io,
    isUserOnline(userId: string) {
      return (onlineSocketsByUser.get(userId)?.size ?? 0) > 0;
    },
  };
}

