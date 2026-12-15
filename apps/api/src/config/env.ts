import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

function loadRootEnvIfPresent() {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "../../.env"),
  ];
  for (const envPath of candidates) {
    if (existsSync(envPath)) {
      process.loadEnvFile(envPath);
      break;
    }
  }
}

loadRootEnvIfPresent();

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  API_HOST: z.string().default("0.0.0.0"),
  DATABASE_URL: z.string().min(1),
  APP_ORIGIN: z.string().default("http://localhost:5173"),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  COOKIE_SECRET: z.string().min(16),
  MEDIA_ROOT: z.string().default("./data/media"),
  MAX_UPLOAD_CHUNK_BYTES: z.coerce.number().int().positive().default(50 * 1024 * 1024),
  VAPID_SUBJECT: z.string().default("mailto:admin@family.local"),
  VAPID_PUBLIC_KEY: z.string().optional().default(""),
  VAPID_PRIVATE_KEY: z.string().optional().default(""),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(): AppEnv {
  return EnvSchema.parse({
    NODE_ENV: process.env.NODE_ENV,
    API_PORT: process.env.API_PORT,
    API_HOST: process.env.API_HOST,
    DATABASE_URL:
      process.env.DATABASE_URL ??
      "postgresql://maru:change_me_strong_db_password@localhost:5432/maru",
    APP_ORIGIN: process.env.APP_ORIGIN,
    JWT_ACCESS_SECRET:
      process.env.JWT_ACCESS_SECRET ?? "dev-access-secret-change-in-production",
    JWT_REFRESH_SECRET:
      process.env.JWT_REFRESH_SECRET ?? "dev-refresh-secret-change-in-production",
    COOKIE_SECRET:
      process.env.COOKIE_SECRET ?? "dev-cookie-secret-change-in-production",
    MEDIA_ROOT: process.env.MEDIA_ROOT,
    MAX_UPLOAD_CHUNK_BYTES: process.env.MAX_UPLOAD_CHUNK_BYTES,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT,
    VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
  });
}

