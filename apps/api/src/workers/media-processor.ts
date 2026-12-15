import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { eq } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import PgBoss from "pg-boss";
import sharp from "sharp";
import type { AppEnv } from "../config/env.js";
import type { Database } from "../db/index.js";
import { media } from "../db/schema.js";
import { safeResolveMediaPath } from "../lib/media-files.js";
import type { PushService } from "../services/push.js";

const execFileAsync = promisify(execFile);

export const MEDIA_QUEUE_NAME = "media-process";
export const EVENT_REMINDER_QUEUE_NAME = "event-reminders";

let ffmpegAvailablePromise: Promise<boolean> | null = null;

export async function checkFfmpegAvailable(): Promise<boolean> {
  if (!ffmpegAvailablePromise) {
    ffmpegAvailablePromise = execFileAsync("ffmpeg", ["-version"])
      .then(() => true)
      .catch(() => false);
  }
  return ffmpegAvailablePromise;
}

function extractExifTakenAt(exifBuffer?: Buffer): Date | null {
  if (!exifBuffer) return null;
  const text = exifBuffer.toString("latin1");
  const match = text.match(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  if (!match) return null;

  const [, y, m, d, hh, mm, ss] = match;
  const iso = `${y}-${m}-${d}T${hh}:${mm}:${ss}`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function processImageMedia(
  mediaRoot: string,
  row: typeof media.$inferSelect
) {
  const srcAbs = safeResolveMediaPath(mediaRoot, row.originalPath);
  const yearMonth = row.createdAt.toISOString().slice(0, 7);
  const thumbRel = path.posix.join("thumbnails", yearMonth, `${row.id}.webp`);
  const thumbAbs = safeResolveMediaPath(mediaRoot, thumbRel);

  await mkdir(path.dirname(thumbAbs), { recursive: true });

  const image = sharp(srcAbs);
  const meta = await image.metadata();

  const needsSwap =
    meta.orientation !== undefined && meta.orientation >= 5 && meta.orientation <= 8;
  const width = needsSwap ? (meta.height ?? null) : (meta.width ?? null);
  const height = needsSwap ? (meta.width ?? null) : (meta.height ?? null);
  const exifTakenAt = row.takenAt ?? extractExifTakenAt(meta.exif);

  await sharp(srcAbs)
    .rotate()
    .resize({
      width: 960,
      height: 960,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toFile(thumbAbs);

  return {
    thumbnailPath: thumbRel,
    processedPath: null as string | null,
    width,
    height,
    durationSeconds: null as number | null,
    takenAt: exifTakenAt,
  };
}

async function processVideoMedia(
  mediaRoot: string,
  row: typeof media.$inferSelect,
  logger?: FastifyBaseLogger
) {
  const hasFfmpeg = await checkFfmpegAvailable();
  if (!hasFfmpeg) {
    logger?.warn(
      { mediaId: row.id },
      "ffmpeg not found on PATH; marking video ready with original stream"
    );
    return {
      thumbnailPath: null as string | null,
      processedPath: null as string | null,
      width: row.width,
      height: row.height,
      durationSeconds: row.durationSeconds,
      takenAt: row.takenAt,
    };
  }

  const srcAbs = safeResolveMediaPath(mediaRoot, row.originalPath);
  const yearMonth = row.createdAt.toISOString().slice(0, 7);
  const thumbRel = path.posix.join("thumbnails", yearMonth, `${row.id}.webp`);
  const processedRel = path.posix.join("processed", yearMonth, `${row.id}.mp4`);
  const thumbAbs = safeResolveMediaPath(mediaRoot, thumbRel);
  const processedAbs = safeResolveMediaPath(mediaRoot, processedRel);

  await mkdir(path.dirname(thumbAbs), { recursive: true });
  await mkdir(path.dirname(processedAbs), { recursive: true });

  let width: number | null = null;
  let height: number | null = null;
  let durationSeconds: number | null = null;

  try {
    const { stdout } = await execFileAsync("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height",
      "-show_entries",
      "format=duration",
      "-of",
      "json",
      srcAbs,
    ]);
    const info = JSON.parse(stdout) as {
      streams?: Array<{ width?: number; height?: number }>;
      format?: { duration?: string };
    };
    width = info.streams?.[0]?.width ?? null;
    height = info.streams?.[0]?.height ?? null;
    const dur = info.format?.duration ? Number.parseFloat(info.format.duration) : NaN;
    if (!Number.isNaN(dur)) {
      durationSeconds = Math.max(1, Math.round(dur));
    }
  } catch (err) {
    logger?.warn({ err, mediaId: row.id }, "ffprobe metadata extraction failed");
  }

  let thumbnailPath: string | null = null;
  try {
    await execFileAsync("ffmpeg", [
      "-ss",
      "00:00:00.3",
      "-i",
      srcAbs,
      "-frames:v",
      "1",
      "-vf",
      "scale=960:-2",
      "-y",
      thumbAbs,
    ]);
    thumbnailPath = thumbRel;
  } catch {
    try {
      await execFileAsync("ffmpeg", [
        "-i",
        srcAbs,
        "-frames:v",
        "1",
        "-vf",
        "scale=960:-2",
        "-y",
        thumbAbs,
      ]);
      thumbnailPath = thumbRel;
    } catch (err) {
      logger?.warn({ err, mediaId: row.id }, "Video thumbnail extraction failed");
    }
  }

  let processedPath: string | null = null;
  try {
    await execFileAsync("ffmpeg", [
      "-i",
      srcAbs,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-pix_fmt",
      "yuv420p",
      "-vf",
      "scale='min(1920,iw)':-2",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      "-y",
      processedAbs,
    ]);
    processedPath = processedRel;
  } catch (err) {
    logger?.warn({ err, mediaId: row.id }, "Video transcoding failed; falling back to original");
  }

  return {
    thumbnailPath,
    processedPath,
    width,
    height,
    durationSeconds,
    takenAt: row.takenAt,
  };
}

export async function processMediaById(
  deps: { db: Database; mediaRoot: string; logger?: FastifyBaseLogger },
  mediaId: string
) {
  const { db, mediaRoot, logger } = deps;

  const [row] = await db
    .select()
    .from(media)
    .where(eq(media.id, mediaId))
    .limit(1);

  if (!row) return;

  await db
    .update(media)
    .set({ status: "processing" })
    .where(eq(media.id, mediaId));

  try {
    const result =
      row.type === "image"
        ? await processImageMedia(mediaRoot, row)
        : await processVideoMedia(mediaRoot, row, logger);

    await db
      .update(media)
      .set({
        status: "ready",
        thumbnailPath: result.thumbnailPath,
        processedPath: result.processedPath,
        width: result.width,
        height: result.height,
        durationSeconds: result.durationSeconds,
        takenAt: result.takenAt,
      })
      .where(eq(media.id, mediaId));
  } catch (err) {
    logger?.error({ err, mediaId }, "Media processing failed");
    await db
      .update(media)
      .set({ status: "failed" })
      .where(eq(media.id, mediaId));
  }
}

export type EnqueueMediaFn = (mediaId: string) => Promise<void>;

export async function startMediaWorker(deps: {
  env: AppEnv;
  db: Database;
  logger?: FastifyBaseLogger;
  pushService?: PushService;
}) {
  const { env, db, logger, pushService } = deps;
  const boss = new PgBoss({
    connectionString: env.DATABASE_URL,
  });

  boss.on("error", (err) => {
    logger?.error({ err }, "pg-boss error");
  });

  await boss.start();
  await boss.createQueue(MEDIA_QUEUE_NAME);

  await boss.work<{ mediaId: string }>(MEDIA_QUEUE_NAME, async (jobs) => {
    for (const job of jobs) {
      if (job.data?.mediaId) {
        await processMediaById(
          { db, mediaRoot: env.MEDIA_ROOT, logger },
          job.data.mediaId
        );
      }
    }
  });

  if (pushService) {
    await boss.createQueue(EVENT_REMINDER_QUEUE_NAME);
    await boss.schedule(
      EVENT_REMINDER_QUEUE_NAME,
      "0 9 * * *",
      {},
      { tz: "Asia/Seoul" }
    );
    await boss.work(EVENT_REMINDER_QUEUE_NAME, async () => {
      await pushService.sendUpcomingEventReminders();
    });
  }

  const enqueueMedia: EnqueueMediaFn = async (mediaId: string) => {
    await boss.send(MEDIA_QUEUE_NAME, { mediaId });
  };

  return {
    boss,
    enqueueMedia,
    async stop() {
      await boss.stop({ graceful: true, timeout: 10_000 });
    },
  };
}

