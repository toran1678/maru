import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "drizzle-kit";

for (const envPath of [
  path.resolve(process.cwd(), ".env"),
  path.resolve(process.cwd(), "../../.env"),
]) {
  if (existsSync(envPath)) {
    process.loadEnvFile(envPath);
    break;
  }
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgresql://maru:change_me_strong_db_password@localhost:5433/maru",
  },
  verbose: true,
  strict: true,
});

