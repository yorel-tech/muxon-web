import { endExpiredSession, getAccessToken, leaveIfSignedOut } from "@/lib/oidc";
import { ApiError, apiGet, apiPost } from "@/lib/api";

export const DEFAULT_CHUNK_SIZE = 64 * 1024 * 1024; // 64 MiB

export interface UploadSessionDto {
  id: string;
  itemId?: string;
  status?: string;
  totalSize?: number;
  chunkSize?: number;
  uploadedBytes?: number;
  checksumAlgorithm?: string;
  expectedChecksum?: string;
  expiresAt?: string;
}

function uploadBasePath(
  scope: "platform" | "tenant",
  libraryId: string,
  itemId: string,
  tenantId?: string
): string {
  if (scope === "platform") {
    return `/api/v1/platform/content-libraries/${libraryId}/items/${itemId}/uploads`;
  }
  if (!tenantId) throw new Error("tenantId required for tenant-scoped upload");
  return `/api/v1/tenants/${tenantId}/content-libraries/${libraryId}/items/${itemId}/uploads`;
}

/**
 * Initiate upload session (JSON). Backend may return 404 if upload API is not deployed.
 */
export async function initiateUploadSession(
  scope: "platform" | "tenant",
  libraryId: string,
  itemId: string,
  body: {
    totalSize: number;
    checksumAlgorithm: string;
    expectedChecksum: string;
    chunkSizeHint?: number;
  },
  tenantId?: string
): Promise<UploadSessionDto> {
  const base = uploadBasePath(scope, libraryId, itemId, tenantId);
  return apiPost<UploadSessionDto>(base, body);
}

export async function getUploadSession(
  scope: "platform" | "tenant",
  libraryId: string,
  itemId: string,
  uploadId: string,
  tenantId?: string
): Promise<UploadSessionDto> {
  const base = uploadBasePath(scope, libraryId, itemId, tenantId);
  return apiGet<UploadSessionDto>(`${base}/${uploadId}`);
}

export async function completeUploadSession(
  scope: "platform" | "tenant",
  libraryId: string,
  itemId: string,
  uploadId: string,
  tenantId?: string
): Promise<unknown> {
  const base = uploadBasePath(scope, libraryId, itemId, tenantId);
  return apiPost(`${base}/${uploadId}/complete`, {});
}

/** Longer than another copy of the API needs to take over the work of one that died. */
const GIVE_UP_AFTER_MS = 4 * 60 * 1000;
const LONGEST_PAUSE_MS = 5000;

/** Pauses between attempts, until there was no progress for too long. */
class Patience {
  private since = Date.now();
  private pause = 500;

  constructor(private readonly signal?: AbortSignal) {}

  progress() {
    this.since = Date.now();
    this.pause = 500;
  }

  /** Waits before the next attempt, or throws the error when it is time to give up. */
  async wait(error: unknown) {
    if (this.signal?.aborted || Date.now() - this.since > GIVE_UP_AFTER_MS) throw error;
    const pause = this.pause;
    this.pause = Math.min(pause * 2, LONGEST_PAUSE_MS);
    await new Promise((resolve) => setTimeout(resolve, pause));
  }
}

/**
 * Whether the answer came from something in front of the API that could not reach it. The console's
 * own server answers with a plain 500 then, while the errors of the API have a code.
 */
function isUnreachable(status: number, code: string | null): boolean {
  return status === 502 || status === 503 || status === 504 || (status === 500 && !code);
}

/** Whether the request may succeed when it is repeated: fetch rejects when there is no answer. */
function isInterruption(error: unknown): boolean {
  return (
    error instanceof TypeError ||
    (error instanceof ApiError && isUnreachable(error.status, error.code))
  );
}

function errorCode(body: string): string | null {
  try {
    return (JSON.parse(body) as { code?: string }).code ?? null;
  } catch {
    return null;
  }
}

export interface UploadProgress {
  uploadedBytes: number;
  totalSize: number;
  phase: "hashing" | "uploading" | "completing" | "done" | "error";
  message?: string;
}

export interface UploadFileInChunksOptions {
  scope: "platform" | "tenant";
  libraryId: string;
  itemId: string;
  uploadId: string;
  file: File;
  totalSize: number;
  chunkSize?: number;
  tenantId?: string;
  onProgress?: (p: UploadProgress) => void;
  signal?: AbortSignal;
}

/**
 * Stream file chunks via PUT with Content-Range (per content upload API plan).
 *
 * When the API does not answer, the upload goes on from what it has received so far, on whichever
 * copy of the API answers next.
 */
export async function uploadFileInChunks(options: UploadFileInChunksOptions): Promise<void> {
  const {
    scope,
    libraryId,
    itemId,
    uploadId,
    file,
    totalSize,
    chunkSize = DEFAULT_CHUNK_SIZE,
    tenantId,
    onProgress,
    signal,
  } = options;

  const base = uploadBasePath(scope, libraryId, itemId, tenantId);
  let uploaded = 0;
  const patience = new Patience(signal);

  const resume = async (reason: unknown) => {
    for (let error = reason; ;) {
      await patience.wait(error);
      try {
        const session = await getUploadSession(scope, libraryId, itemId, uploadId, tenantId);
        const received = Number(session.uploadedBytes ?? uploaded);
        if (received > uploaded) patience.progress();
        uploaded = received;
        return;
      } catch (next) {
        if (!isInterruption(next)) throw next;
        error = next;
      }
    }
  };

  while (uploaded < totalSize) {
    if (signal?.aborted) throw new Error("Upload cancelled");
    const end = Math.min(uploaded + chunkSize, totalSize) - 1;
    const blob = file.slice(uploaded, end + 1);
    const range = `bytes ${uploaded}-${end}/${totalSize}`;

    onProgress?.({
      uploadedBytes: uploaded,
      totalSize,
      phase: "uploading",
      message: `Uploading ${uploaded}–${end + 1} of ${totalSize}`,
    });

    // The upload can outlast a token, so each chunk uses the current one.
    const token = await getAccessToken();
    if (!token) {
      await leaveIfSignedOut();
      throw new Error("Authentication required for upload");
    }

    let res: Response;
    try {
      res = await fetch(`${base}/${uploadId}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/octet-stream",
          "Content-Range": range,
        },
        body: blob,
        signal,
      });
    } catch (error) {
      if (!isInterruption(error)) throw error;
      await resume(error);
      continue;
    }

    // Another request writes to this upload, or the server has less than we thought.
    if (res.status === 308) {
      await resume(new Error("Chunk upload failed: the upload is in use"));
      continue;
    }

    if (res.status === 401) {
      await endExpiredSession();
      throw new Error("Authentication expired. Redirecting to login...");
    }

    if (!res.ok) {
      let detail = "";
      try {
        detail = await res.text();
      } catch {
        /* ignore */
      }
      const error = new Error(`Chunk upload failed: ${res.status} ${detail}`);
      if (!isUnreachable(res.status, errorCode(detail))) throw error;
      await resume(error);
      continue;
    }

    uploaded = end + 1;
    patience.progress();
    onProgress?.({ uploadedBytes: uploaded, totalSize, phase: "uploading" });
  }

  onProgress?.({ uploadedBytes: totalSize, totalSize, phase: "completing" });
  for (let interrupted = false; ;) {
    try {
      await completeUploadSession(scope, libraryId, itemId, uploadId, tenantId);
      break;
    } catch (error) {
      // After an interruption, the first request may still be at work, which answers with 409.
      const busy = interrupted && error instanceof ApiError && error.status === 409;
      if (!busy && !isInterruption(error)) throw error;
      interrupted = true;
      await patience.wait(error);
    }
  }
  onProgress?.({ uploadedBytes: totalSize, totalSize, phase: "done" });
}
