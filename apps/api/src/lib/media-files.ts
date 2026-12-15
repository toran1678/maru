import { createReadStream } from "node:fs";
import { stat, unlink } from "node:fs/promises";
import path from "node:path";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { MediaItem } from "@maru/shared";
import type { media } from "../db/schema.js";

export type MediaRow = typeof media.$inferSelect;

export function safeResolveMediaPath(mediaRoot: string, relativePath: string): string {
  const rootAbs = path.resolve(mediaRoot);
  const resolved = path.resolve(rootAbs, relativePath);
  if (resolved !== rootAbs && !resolved.startsWith(rootAbs + path.sep)) {
    throw new Error("Invalid media path");
  }
  return resolved;
}

export function serializeMediaItem(row: MediaRow): MediaItem {
  return {
    id: row.id,
    postId: row.postId,
    type: row.type,
    status: row.status,
    mimeType: row.mimeType,
    width: row.width,
    height: row.height,
    durationSeconds: row.durationSeconds,
    takenAt: row.takenAt ? row.takenAt.toISOString() : null,
    sizeBytes: row.sizeBytes,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    thumbnailUrl: `/api/media/${row.id}/thumbnail`,
    streamUrl: `/api/media/${row.id}/stream`,
    originalUrl: `/api/media/${row.id}/original`,
  };
}

export async function deleteMediaFilesForRows(
  mediaRoot: string,
  rows: Array<Pick<MediaRow, "originalPath" | "thumbnailPath" | "processedPath">>
) {
  const pathsToDelete: string[] = [];
  for (const row of rows) {
    pathsToDelete.push(row.originalPath);
    if (row.thumbnailPath) pathsToDelete.push(row.thumbnailPath);
    if (row.processedPath) pathsToDelete.push(row.processedPath);
  }

  await Promise.all(
    pathsToDelete.map(async (relPath) => {
      try {
        const full = safeResolveMediaPath(mediaRoot, relPath);
        await unlink(full);
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code !== "ENOENT") {
          // Best-effort cleanup
        }
      }
    })
  );
}

export async function sendFileWithRange(
  request: FastifyRequest,
  reply: FastifyReply,
  fullPath: string,
  options: {
    mimeType: string;
    cacheControl?: string;
    downloadName?: string;
  }
) {
  let fileStat;
  try {
    fileStat = await stat(fullPath);
  } catch {
    return reply.code(404).send({ message: "미디어 파일을 찾을 수 없습니다." });
  }

  const totalSize = fileStat.size;
  reply.header("Accept-Ranges", "bytes");
  reply.header("Content-Type", options.mimeType);
  reply.header(
    "Cache-Control",
    options.cacheControl ?? "private, max-age=86400"
  );

  if (options.downloadName) {
    const encoded = encodeURIComponent(options.downloadName);
    reply.header(
      "Content-Disposition",
      `attachment; filename="maru-media"; filename*=UTF-8''${encoded}`
    );
  }

  const rangeHeader = request.headers.range;
  if (rangeHeader && rangeHeader.startsWith("bytes=")) {
    const [startStr, endStr] = rangeHeader.replace("bytes=", "").split("-");
    const start = startStr ? Number.parseInt(startStr, 10) : 0;
    const end = endStr ? Number.parseInt(endStr, 10) : totalSize - 1;

    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start < 0 ||
      end >= totalSize ||
      start > end
    ) {
      reply.header("Content-Range", `bytes */${totalSize}`);
      return reply.code(416).send();
    }

    const chunkSize = end - start + 1;
    reply.code(206);
    reply.header("Content-Range", `bytes ${start}-${end}/${totalSize}`);
    reply.header("Content-Length", chunkSize);
    return reply.send(createReadStream(fullPath, { start, end }));
  }

  reply.header("Content-Length", totalSize);
  return reply.send(createReadStream(fullPath));
}

