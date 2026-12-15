import type { FastifyReply } from "fastify";
import type { AppEnv } from "../config/env.js";

export const ACCESS_COOKIE_NAME = "maru_access";
export const REFRESH_COOKIE_NAME = "maru_refresh";

export const ACCESS_TTL_SECONDS = 15 * 60; // 15분
export const REFRESH_TTL_SECONDS = 90 * 24 * 60 * 60; // 90일 (부모님 장기 로그인 유지)

export function setAuthCookies(
  reply: FastifyReply,
  env: AppEnv,
  tokens: { accessToken: string; refreshToken: string }
) {
  const isProd = env.NODE_ENV === "production";

  reply.setCookie(ACCESS_COOKIE_NAME, tokens.accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: ACCESS_TTL_SECONDS,
  });

  reply.setCookie(REFRESH_COOKIE_NAME, tokens.refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/api",
    maxAge: REFRESH_TTL_SECONDS,
  });
}

export function clearAuthCookies(reply: FastifyReply, env: AppEnv) {
  const isProd = env.NODE_ENV === "production";

  reply.clearCookie(ACCESS_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
  });

  reply.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/api",
  });
}

