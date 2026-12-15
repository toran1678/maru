import {
  DEFAULT_UPLOAD_CHUNK_BYTES,
  type InitUploadResponse,
  type MediaItem,
} from "@maru/shared";
import { ApiError, apiFetch } from "./api.js";

export async function uploadMediaFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<MediaItem> {
  const chunkSize = DEFAULT_UPLOAD_CHUNK_BYTES;
  const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
  const mimeType =
    file.type ||
    (/\.(mp4|mov|webm|m4v)$/i.test(file.name) ? "video/mp4" : "image/jpeg");

  const init = await apiFetch<InitUploadResponse>("/api/media/upload/init", {
    method: "POST",
    body: JSON.stringify({
      fileName: file.name,
      mimeType,
      sizeBytes: file.size,
      totalChunks,
      takenAt: file.lastModified
        ? new Date(file.lastModified).toISOString()
        : null,
    }),
  });

  const effectiveChunkSize = init.chunkSizeBytes || chunkSize;
  const effectiveTotal = Math.max(1, Math.ceil(file.size / effectiveChunkSize));

  for (let index = 0; index < effectiveTotal; index++) {
    const start = index * effectiveChunkSize;
    const end = Math.min(file.size, start + effectiveChunkSize);
    const slice = file.slice(start, end);

    const res = await fetch(
      `/api/media/upload/${init.uploadId}/chunk?index=${index}`,
      {
        method: "PUT",
        credentials: "include",
        headers: {
          "Content-Type": "application/octet-stream",
        },
        body: slice,
      }
    );

    if (!res.ok) {
      let msg = "파일 조각 업로드에 실패했습니다.";
      try {
        const body = (await res.json()) as { message?: string };
        if (body.message) msg = body.message;
      } catch {
        // ignore parse error
      }
      throw new ApiError(res.status, msg);
    }

    onProgress?.(Math.round(((index + 1) / effectiveTotal) * 95));
  }

  const completed = await apiFetch<{ media: MediaItem }>(
    `/api/media/upload/${init.uploadId}/complete`,
    {
      method: "POST",
    }
  );

  onProgress?.(100);
  return completed.media;
}

