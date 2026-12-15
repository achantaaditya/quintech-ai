import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { generateId } from "@/lib/utils";

export type PrivateBucket =
  | "generated-documents"
  | "generated-images"
  | "uploaded-documents";

export type AllowedFileType =
  | "pdf"
  | "docx"
  | "xlsx"
  | "pptx"
  | "png"
  | "jpg"
  | "webp"
  | "txt"
  | "csv"
  | "md";

export const BUCKET_MAX_BYTES: Record<PrivateBucket, number> = {
  "generated-documents": 25 * 1024 * 1024, // 25 MB
  "generated-images": 15 * 1024 * 1024, // 15 MB
  "uploaded-documents": 15 * 1024 * 1024, // 15 MB
};

export const SIGNED_URL_TTL_SECONDS = 60;

/**
 * Sanitizes a user-supplied or generated filename to prevent path traversal,
 * directory separators, control characters, or empty/hidden names.
 */
export function sanitizeFileName(rawName: string): string {
  const base = rawName
    .replace(/\\/g, "/")
    .split("/")
    .pop() || "file";

  const cleaned = base
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^\.+/, "")
    .replace(/_+/g, "_")
    .slice(0, 120);

  return cleaned || "document";
}

export function buildUserStoragePath(userId: string, fileName: string): string {
  const safeUserId = userId.replace(/[^a-zA-Z0-9-]/g, "");
  if (!safeUserId) {
    throw new Error("Invalid user id for storage path.");
  }
  const safeName = sanitizeFileName(fileName);
  return `${safeUserId}/${generateId()}-${safeName}`;
}

export function assertOwnerStoragePath(userId: string, storagePath: string): boolean {
  if (!userId || !storagePath) return false;
  if (storagePath.includes("..") || storagePath.startsWith("/")) return false;
  return storagePath.startsWith(`${userId}/`);
}

export async function uploadPrivateFileAndRecord(params: {
  userId: string;
  bucket: PrivateBucket;
  fileName: string;
  fileType: AllowedFileType;
  contentType: string;
  generationType: string;
  data: Uint8Array | Buffer;
}): Promise<{
  id: string;
  fileName: string;
  fileType: AllowedFileType;
  storageBucket: PrivateBucket;
  storagePath: string;
  fileSize: number;
  signedUrl: string;
}> {
  const maxBytes = BUCKET_MAX_BYTES[params.bucket];
  if (params.data.byteLength <= 0 || params.data.byteLength > maxBytes) {
    throw new Error(
      `File size (${params.data.byteLength} bytes) exceeds allowed limit of ${Math.round(
        maxBytes / (1024 * 1024)
      )} MB.`
    );
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    throw new Error(
      "Storage service is not configured on the server (missing SUPABASE_SERVICE_ROLE_KEY)."
    );
  }

  const safeFileName = sanitizeFileName(params.fileName);
  const storagePath = buildUserStoragePath(params.userId, safeFileName);

  const { error: uploadErr } = await admin.storage
    .from(params.bucket)
    .upload(storagePath, params.data, {
      contentType: params.contentType,
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(`Storage upload failed: ${uploadErr.message}`);
  }

  const { data: row, error: dbErr } = await admin
    .from("generated_files")
    .insert({
      user_id: params.userId,
      file_name: safeFileName,
      file_type: params.fileType,
      storage_bucket: params.bucket,
      storage_path: storagePath,
      generation_type: params.generationType,
      file_size: params.data.byteLength,
    })
    .select("id")
    .single();

  if (dbErr || !row) {
    // Clean up orphaned object if DB insert fails
    await admin.storage.from(params.bucket).remove([storagePath]).catch(() => {});
    throw new Error("Failed to record file metadata in database.");
  }

  const { data: signed, error: signErr } = await admin.storage
    .from(params.bucket)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS, {
      download: safeFileName,
    });

  if (signErr || !signed?.signedUrl) {
    throw new Error("Failed to create short-lived download URL.");
  }

  return {
    id: row.id,
    fileName: safeFileName,
    fileType: params.fileType,
    storageBucket: params.bucket,
    storagePath,
    fileSize: params.data.byteLength,
    signedUrl: signed.signedUrl,
  };
}

export async function createPrivateSignedUpload(params: {
  userId: string;
  bucket: PrivateBucket;
  fileName: string;
}): Promise<{
  storagePath: string;
  token: string;
  safeFileName: string;
}> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    throw new Error(
      "Storage service is not configured on the server (missing SUPABASE_SERVICE_ROLE_KEY)."
    );
  }

  const safeFileName = sanitizeFileName(params.fileName);
  const storagePath = buildUserStoragePath(params.userId, safeFileName);

  const { data, error } = await admin.storage
    .from(params.bucket)
    .createSignedUploadUrl(storagePath);

  if (error || !data?.token) {
    throw new Error(
      `Failed to prepare signed upload URL: ${error?.message || "unknown error"}`
    );
  }

  return {
    storagePath: data.path || storagePath,
    token: data.token,
    safeFileName,
  };
}

export async function recordExistingPrivateFile(params: {
  userId: string;
  bucket: PrivateBucket;
  storagePath: string;
  fileName: string;
  fileType: AllowedFileType;
  generationType: string;
  fileSize: number;
}): Promise<{
  id: string;
  fileName: string;
  fileType: AllowedFileType;
  storageBucket: PrivateBucket;
  storagePath: string;
  fileSize: number;
  signedUrl: string;
}> {
  if (!assertOwnerStoragePath(params.userId, params.storagePath)) {
    throw new Error("Invalid storage path ownership.");
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    throw new Error(
      "Storage service is not configured on the server (missing SUPABASE_SERVICE_ROLE_KEY)."
    );
  }

  const safeFileName = sanitizeFileName(params.fileName);

  const { data: row, error: dbErr } = await admin
    .from("generated_files")
    .insert({
      user_id: params.userId,
      file_name: safeFileName,
      file_type: params.fileType,
      storage_bucket: params.bucket,
      storage_path: params.storagePath,
      generation_type: params.generationType,
      file_size: params.fileSize,
    })
    .select("id")
    .single();

  if (dbErr || !row) {
    await admin.storage
      .from(params.bucket)
      .remove([params.storagePath])
      .catch(() => {});
    throw new Error("Failed to record file metadata in database.");
  }

  const { data: signed, error: signErr } = await admin.storage
    .from(params.bucket)
    .createSignedUrl(params.storagePath, SIGNED_URL_TTL_SECONDS, {
      download: safeFileName,
    });

  if (signErr || !signed?.signedUrl) {
    throw new Error("Failed to create short-lived download URL.");
  }

  return {
    id: row.id,
    fileName: safeFileName,
    fileType: params.fileType,
    storageBucket: params.bucket,
    storagePath: params.storagePath,
    fileSize: params.fileSize,
    signedUrl: signed.signedUrl,
  };
}

export async function createOwnedSignedDownloadUrl(params: {
  userId: string;
  fileId: string;
}): Promise<{
  ok: true;
  url: string;
  fileName: string;
  fileType: string;
  expiresInSeconds: number;
} | { ok: false; status: 403 | 404 | 503; error: string }> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      ok: false,
      status: 503,
      error: "Storage service is not configured on the server.",
    };
  }

  const { data: record, error } = await admin
    .from("generated_files")
    .select("id, user_id, file_name, file_type, storage_bucket, storage_path")
    .eq("id", params.fileId)
    .maybeSingle();

  if (error || !record) {
    return { ok: false, status: 404, error: "File not found." };
  }

  if (
    record.user_id !== params.userId ||
    !assertOwnerStoragePath(params.userId, record.storage_path)
  ) {
    return {
      ok: false,
      status: 403,
      error: "You do not have permission to download this file.",
    };
  }

  const { data: signed, error: signErr } = await admin.storage
    .from(record.storage_bucket)
    .createSignedUrl(record.storage_path, SIGNED_URL_TTL_SECONDS, {
      download: record.file_name,
    });

  if (signErr || !signed?.signedUrl) {
    return {
      ok: false,
      status: 404,
      error: "Stored file object could not be located.",
    };
  }

  return {
    ok: true,
    url: signed.signedUrl,
    fileName: record.file_name,
    fileType: record.file_type,
    expiresInSeconds: SIGNED_URL_TTL_SECONDS,
  };
}

export async function deleteOwnedStoredFile(params: {
  userId: string;
  fileId: string;
}): Promise<{ ok: true } | { ok: false; status: 403 | 404 | 500 | 503; error: string }> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      ok: false,
      status: 503,
      error: "Storage service is not configured on the server.",
    };
  }

  const { data: record } = await admin
    .from("generated_files")
    .select("id, user_id, storage_bucket, storage_path")
    .eq("id", params.fileId)
    .maybeSingle();

  if (!record) {
    return { ok: false, status: 404, error: "File not found." };
  }

  if (
    record.user_id !== params.userId ||
    !assertOwnerStoragePath(params.userId, record.storage_path)
  ) {
    return {
      ok: false,
      status: 403,
      error: "You do not have permission to delete this file.",
    };
  }

  await admin.storage
    .from(record.storage_bucket)
    .remove([record.storage_path])
    .catch(() => {});

  const { error: delErr } = await admin
    .from("generated_files")
    .delete()
    .eq("id", params.fileId)
    .eq("user_id", params.userId);

  if (delErr) {
    return {
      ok: false,
      status: 500,
      error: "Failed to remove file record.",
    };
  }

  return { ok: true };
}

/**
 * Purges expired uploaded documents older than `maxAgeDays` (default 30 days).
 * Safe to invoke from an admin maintenance endpoint or cron job.
 */
export async function cleanupOldUploads(maxAgeDays = 30): Promise<{
  removedCount: number;
}> {
  const admin = getSupabaseAdminClient();
  if (!admin) return { removedCount: 0 };

  const cutoffIso = new Date(
    Date.now() - Math.max(1, maxAgeDays) * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data: staleRows } = await admin
    .from("generated_files")
    .select("id, storage_path")
    .eq("storage_bucket", "uploaded-documents")
    .lt("created_at", cutoffIso)
    .limit(200);

  if (!staleRows || staleRows.length === 0) {
    return { removedCount: 0 };
  }

  const paths = staleRows.map((r) => r.storage_path);
  const ids = staleRows.map((r) => r.id);

  await admin.storage.from("uploaded-documents").remove(paths).catch(() => {});
  await admin.from("generated_files").delete().in("id", ids);

  return { removedCount: staleRows.length };
}
