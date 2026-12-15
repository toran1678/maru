import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { createReadStream } from "node:fs";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import {
  DEFAULT_UPLOAD_CHUNK_BYTES,
  InitUploadSchema,
  type InitUploadResponse,
} from "@maru/shared";
import type { AppEnv } from "../config/env.js";
import type { Database } from "../db/index.js";
import { media } from "../db/schema.js";
import { createAuthGuards } from "../lib/auth-middleware.js";
import {
  safeResolveMediaPath,
  sendFileWithRange,
  serializeMediaItem,
} from "../lib/media-files.js";
import type { EnqueueMediaFn } from "../workers/media-processor.js";

interface UploadSessionMeta {
  uploadId: string;
  uploaderId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  totalChunks: number;
  takenAt: string | null;
}

function getSafeExtension(fileName: string, mimeType: string): string {
  const rawExt = path.extname(fileName).toLowerCase().replace(/[^a-z0-9.]/g, "");
  if (rawExt && rawExt.length <= 10) {
    return rawExt;
  }
  if (mimeType === "image/jpeg") return ".jpg";
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/webp") return ".webp";
  if (mimeType === "video/mp4") return ".mp4";
  if (mimeType === "video/quicktime") return ".mov";
  return "";
}

export async function registerMediaRoutes(
  app: FastifyInstance,
  deps: { env: AppEnv; db: Database; enqueueMedia?: EnqueueMediaFn }
) {
  const { env, db, enqueueMedia } = deps;
  const { requireAuth } = createAuthGuards(deps);

  app.addContentTypeParser(
    "application/octet-stream",
    { parseAs: "buffer", bodyLimit: env.MAX_UPLOAD_CHUNK_BYTES + 1024 * 1024 },
    (_request, body, done) => {
      done(null, body);
    }
  );

  app.post<{ Reply: InitUploadResponse }>(
    "/api/media/upload/init",
    { preHandler: requireAuth },
    async (request, reply) => {
      const input = InitUploadSchema.parse(request.body);
      const uploadId = randomUUID();
      const tmpDir = safeResolveMediaPath(env.MEDIA_ROOT, "tmp");
      await mkdir(tmpDir, { recursive: true });

      const meta: UploadSessionMeta = {
        uploadId,
        uploaderId: request.currentUser!.id,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        totalChunks: input.totalChunks,
        takenAt: input.takenAt ?? null,
      };

      await writeFile(
        path.join(tmpDir, `${uploadId}.meta.json`),
        JSON.stringify(meta),
        "utf8"
      );

      return reply.code(201).send({
        uploadId,
        chunkSizeBytes: Math.min(
          DEFAULT_UPLOAD_CHUNK_BYTES,
          env.MAX_UPLOAD_CHUNK_BYTES
        ),
      });
    }
  );

  app.put<{
    Params: { uploadId: string };
    Querystring: { index?: string };
  }>(
    "/api/media/upload/:uploadId/chunk",
    { preHandler: requireAuth },
    async (request, reply) => {
      const uploadId = request.params.uploadId;
      const chunkIndex = Number.parseInt(request.query.index ?? "", 10);

      if (!/^[0-9a-f-]{36}$/i.test(uploadId)) {
        return reply.code(400).send({ message: "유효하지 않은 업로드 ID입니다." });
      }

      const tmpDir = safeResolveMediaPath(env.MEDIA_ROOT, "tmp");
      const metaPath = path.join(tmpDir, `${uploadId}.meta.json`);

      let meta: UploadSessionMeta;
      try {
        meta = JSON.parse(await readFile(metaPath, "utf8")) as UploadSessionMeta;
      } catch {
        return reply.code(404).send({ message: "업로드 세션을 찾을 수 없습니다." });
      }

      if (meta.uploaderId !== request.currentUser!.id) {
        return reply.code(403).send({ message: "접근 권한이 없습니다." });
      }

      if (
        Number.isNaN(chunkIndex) ||
        chunkIndex < 0 ||
        chunkIndex >= meta.totalChunks
      ) {
        return reply.code(400).send({ message: "잘못된 청크 번호입니다." });
      }

      if (!Buffer.isBuffer(request.body)) {
        return reply.code(400).send({ message: "바이너리 청크 데이터가 필요합니다." });
      }

      await writeFile(path.join(tmpDir, `${uploadId}.part.${chunkIndex}`), request.body);
      return { ok: true, index: chunkIndex };
    }
  );

  app.post<{ Params: { uploadId: string } }>(
    "/api/media/upload/:uploadId/complete",
    { preHandler: requireAuth },
    async (request, reply) => {
      const uploadId = request.params.uploadId;
      if (!/^[0-9a-f-]{36}$/i.test(uploadId)) {
        return reply.code(400).send({ message: "유효하지 않은 업로드 ID입니다." });
      }

      const tmpDir = safeResolveMediaPath(env.MEDIA_ROOT, "tmp");
      const metaPath = path.join(tmpDir, `${uploadId}.meta.json`);

      let meta: UploadSessionMeta;
      try {
        meta = JSON.parse(await readFile(metaPath, "utf8")) as UploadSessionMeta;
      } catch {
        return reply.code(404).send({ message: "업로드 세션을 찾을 수 없습니다." });
      }

      if (meta.uploaderId !== request.currentUser!.id) {
        return reply.code(403).send({ message: "접근 권한이 없습니다." });
      }

      for (let i = 0; i < meta.totalChunks; i++) {
        try {
          await stat(path.join(tmpDir, `${uploadId}.part.${i}`));
        } catch {
          return reply
            .code(400)
            .send({ message: `누락된 파일 조각이 있습니다 (${i + 1}/${meta.totalChunks}).` });
        }
      }

      const mediaId = randomUUID();
      const now = new Date();
      const yearMonth = now.toISOString().slice(0, 7);
      const ext = getSafeExtension(meta.fileName, meta.mimeType);
      const originalRel = path.posix.join("originals", yearMonth, `${mediaId}${ext}`);
      const originalAbs = safeResolveMediaPath(env.MEDIA_ROOT, originalRel);

      await mkdir(path.dirname(originalAbs), { recursive: true });

      const outStream = createWriteStream(originalAbs);
      try {
        for (let i = 0; i < meta.totalChunks; i++) {
          const partPath = path.join(tmpDir, `${uploadId}.part.${i}`);
          await pipeline(createReadStream(partPath), outStream, { end: false });
        }
        await new Promise<void>((resolve, reject) => {
          outStream.end(() => resolve());
          outStream.on("error", reject);
        });
      } finally {
        await rm(metaPath, { force: true });
        await Promise.all(
          Array.from({ length: meta.totalChunks }, (_, i) =>
            rm(path.join(tmpDir, `${uploadId}.part.${i}`), { force: true })
          )
        );
      }

      const finalStat = await stat(originalAbs);
      const mediaType = meta.mimeType.startsWith("video/") ? "video" : "image";

      const [inserted] = await db
        .insert(media)
        .values({
          id: mediaId,
          postId: null,
          uploaderId: request.currentUser!.id,
          type: mediaType,
          status: "pending",
          originalPath: originalRel,
          mimeType: meta.mimeType,
          takenAt: meta.takenAt ? new Date(meta.takenAt) : null,
          sizeBytes: finalStat.size,
        })
        .returning();

      if (!inserted) {
        return reply.code(500).send({ message: "미디어 기록 저장에 실패했습니다." });
      }

      if (enqueueMedia) {
        await enqueueMedia(inserted.id);
      }

      return reply.code(201).send({ media: serializeMediaItem(inserted) });
    }
  );

  app.get<{ Params: { id: string } }>(
    "/api/media/:id",
    { preHandler: requireAuth },
    async (request, reply) => {
      const [row] = await db
        .select()
        .from(media)
        .where(eq(media.id, request.params.id))
        .limit(1);

      if (!row) {
        return reply.code(404).send({ message: "미디어를 찾을 수 없습니다." });
      }

      return { media: serializeMediaItem(row) };
    }
  );

  app.get<{ Params: { id: string } }>(
    "/api/media/:id/thumbnail",
    { preHandler: requireAuth },
    async (request, reply) => {
      const [row] = await db
        .select()
        .from(media)
        .where(eq(media.id, request.params.id))
        .limit(1);

      if (!row) {
        return reply.code(404).send({ message: "미디어를 찾을 수 없습니다." });
      }

      if (row.thumbnailPath) {
        const thumbAbs = safeResolveMediaPath(env.MEDIA_ROOT, row.thumbnailPath);
        return sendFileWithRange(request, reply, thumbAbs, {
          mimeType: "image/webp",
          cacheControl: "private, max-age=604800",
        });
      }

      if (row.type === "image") {
        const origAbs = safeResolveMediaPath(env.MEDIA_ROOT, row.originalPath);
        return sendFileWithRange(request, reply, origAbs, {
          mimeType: row.mimeType,
          cacheControl: "private, max-age=300",
        });
      }

      return reply.code(404).send({ message: "썸네일 생성 중입니다." });
    }
  );

  app.get<{ Params: { id: string } }>(
    "/api/media/:id/stream",
    { preHandler: requireAuth },
    async (request, reply) => {
      const [row] = await db
        .select()
        .from(media)
        .where(eq(media.id, request.params.id))
        .limit(1);

      if (!row) {
        return reply.code(404).send({ message: "미디어를 찾을 수 없습니다." });
      }

      const relPath = row.processedPath ?? row.originalPath;
      const mimeType = row.processedPath ? "video/mp4" : row.mimeType;
      const absPath = safeResolveMediaPath(env.MEDIA_ROOT, relPath);

      return sendFileWithRange(request, reply, absPath, {
        mimeType,
        cacheControl: "private, max-age=604800",
      });
    }
  );

  app.get<{ Params: { id: string } }>(
    "/api/media/:id/original",
    { preHandler: requireAuth },
    async (request, reply) => {
      const [row] = await db
        .select()
        .from(media)
        .where(eq(media.id, request.params.id))
        .limit(1);

      if (!row) {
        return reply.code(404).send({ message: "미디어를 찾을 수 없습니다." });
      }

      const origAbs = safeResolveMediaPath(env.MEDIA_ROOT, row.originalPath);
      const ext = path.extname(row.originalPath);
      const dateStr = (row.takenAt ?? row.createdAt).toISOString().slice(0, 10);

      return sendFileWithRange(request, reply, origAbs, {
        mimeType: row.mimeType,
        cacheControl: "private, max-age=604800",
        downloadName: `maru-${dateStr}-${row.id.slice(0, 6)}${ext}`,
      });
    }
  );
}

