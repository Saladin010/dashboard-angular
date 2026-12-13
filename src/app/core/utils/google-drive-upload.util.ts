export const GOOGLE_DRIVE_CHUNK_BYTES = 8 * 1024 * 1024; // 8 MiB (multiple of 256 KiB)

export interface GoogleDriveUploadOptions {
  resumableUploadUrl: string;
  file: Blob;
  contentType?: string;
  chunkSizeBytes?: number;
  onProgress?: (percent: number, uploadedBytes: number, totalBytes: number) => void;
}

/**
 * Uploads a Blob/File directly to a Google Drive resumable upload session URI
 * in chunked PUT requests, resuming cleanly on HTTP 308 Resume Incomplete via the Range header.
 * Returns the created Google Drive file ID from the final HTTP 200/201 JSON response.
 */
export async function uploadToGoogleDriveResumable(
  options: GoogleDriveUploadOptions
): Promise<string> {
  const {
    resumableUploadUrl,
    file,
    contentType,
    chunkSizeBytes = GOOGLE_DRIVE_CHUNK_BYTES,
    onProgress
  } = options;

  if (!resumableUploadUrl || !resumableUploadUrl.trim()) {
    throw new Error('رابط الرفع المباشر إلى Google Drive غير صالح.');
  }
  if (!file || file.size <= 0) {
    throw new Error('الملف المحدد فارغ أو غير صالح.');
  }

  const totalSize = file.size;
  let offset = 0;
  let stallCount = 0;

  while (offset < totalSize) {
    const end = Math.min(totalSize, offset + chunkSizeBytes);
    const chunk = file.slice(offset, end);
    const headers: Record<string, string> = {
      'Content-Range': `bytes ${offset}-${end - 1}/${totalSize}`
    };
    if (contentType && contentType.trim()) {
      headers['Content-Type'] = contentType;
    }

    const resp = await fetch(resumableUploadUrl, {
      method: 'PUT',
      headers,
      body: chunk
    });

    if (resp.status === 308) {
      const rangeHeader = resp.headers.get('Range') || resp.headers.get('range');
      let nextOffset = end;
      if (rangeHeader) {
        const match = /bytes=\d+-(\d+)/i.exec(rangeHeader);
        if (match) {
          nextOffset = Number(match[1]) + 1;
        }
      }
      if (!Number.isFinite(nextOffset) || nextOffset <= offset) {
        stallCount++;
        if (stallCount > 3) {
          throw new Error('توقف الرفع إلى Google Drive دون تقدم (308 Range stall).');
        }
      } else {
        stallCount = 0;
        offset = Math.min(totalSize, nextOffset);
      }
      onProgress?.(Math.min(99, Math.round((offset / totalSize) * 100)), offset, totalSize);
      continue;
    }

    if (resp.status === 200 || resp.status === 201) {
      let body: { id?: unknown } | null = null;
      try {
        body = (await resp.json()) as { id?: unknown };
      } catch {
        body = null;
      }
      const driveFileId = typeof body?.id === 'string' ? body.id.trim() : '';
      if (!driveFileId) {
        throw new Error('لم يُرجع Google Drive معرف الملف (id) بعد اكتمال الرفع.');
      }
      onProgress?.(100, totalSize, totalSize);
      return driveFileId;
    }

    throw new Error(`Google Drive upload failed (${resp.status})`);
  }

  throw new Error('انتهى الرفع إلى Google Drive دون استلام تأكيد اكتمال الملف.');
}
