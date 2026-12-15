import { z } from "zod";
import { requireApiUser } from "@/lib/auth/session";
import {
  MAX_UPLOAD_BYTES,
  validateAndExtractFileContent,
} from "@/lib/files/extract";
import {
  assertOwnerStoragePath,
  createOwnedSignedDownloadUrl,
  createPrivateSignedUpload,
  recordExistingPrivateFile,
  sanitizeFileName,
  uploadPrivateFileAndRecord,
} from "@/lib/files/storage";
import { checkBurstRateLimit } from "@/lib/quota/rateLimit";
import {
  commitFeatureUsage,
  releaseFeatureUsage,
  reserveFeatureUsage,
} from "@/lib/quota/service";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const ALLOWED_EXTENSIONS = new Set(["pdf", "docx", "txt", "csv", "md", "xlsx", "pptx"]);

const signedUploadJsonSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("prepare"),
    fileName: z.string().trim().min(1).max(200),
    fileSize: z.number().int().positive().max(MAX_UPLOAD_BYTES),
  }),
  z.object({
    action: z.literal("complete"),
    storagePath: z.string().trim().min(10).max(400),
    fileName: z.string().trim().min(1).max(200),
    reservationId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("abort"),
    storagePath: z.string().trim().min(10).max(400),
    reservationId: z.string().uuid(),
  }),
]);

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local-client";
}

function quotaErrorResponse(reservation: {
  code?: string;
  message?: string;
}) {
  const statusCode =
    reservation.code === "ACCOUNT_SUSPENDED"
      ? 403
      : reservation.code === "QUOTA_SERVICE_UNCONFIGURED" ||
        reservation.code === "QUOTA_RPC_ERROR"
      ? 503
      : 429;
  return Response.json(
    { error: reservation.message || "Upload quota limit reached." },
    { status: statusCode }
  );
}

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return Response.json({ files: [] });
  }

  const { data: rows } = await admin
    .from("generated_files")
    .select("id, file_name, file_type, file_size, created_at")
    .eq("user_id", auth.user.id)
    .eq("storage_bucket", "uploaded-documents")
    .order("created_at", { ascending: false })
    .limit(20);

  const files = await Promise.all(
    (rows ?? []).map(async (r) => {
      const signed = await createOwnedSignedDownloadUrl({
        userId: auth.user.id,
        fileId: r.id,
      });
      return {
        id: r.id,
        fileName: r.file_name,
        fileType: r.file_type,
        fileSize: r.file_size,
        createdAt: r.created_at,
        signedUrl: signed.ok ? signed.url : null,
      };
    })
  );

  return Response.json({ files });
}

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const contentTypeHeader = req.headers.get("content-type") || "";

  // Direct-to-Supabase-Storage signed upload protocol (supports up to 10 MB cleanly on Vercel)
  if (contentTypeHeader.includes("application/json")) {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const parsed = signedUploadJsonSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message || "Invalid upload payload." },
        { status: 400 }
      );
    }

    if (parsed.data.action === "prepare") {
      const burst = await checkBurstRateLimit({
        ip: getClientIp(req),
        userId: auth.user.id,
        scope: "file-upload",
      });
      if (!burst.allowed) {
        return Response.json(
          { error: "Too many upload requests. Please pause briefly." },
          { status: 429, headers: { "Retry-After": String(burst.retryAfterSeconds) } }
        );
      }

      const safeName = sanitizeFileName(parsed.data.fileName);
      const ext = safeName.toLowerCase().split(".").pop() || "";
      if (!ALLOWED_EXTENSIONS.has(ext)) {
        return Response.json(
          {
            error:
              "Unsupported file extension. Accepted formats: PDF, DOCX, TXT, CSV, MD, XLSX, PPTX.",
          },
          { status: 400 }
        );
      }

      const reservation = await reserveFeatureUsage(auth.user.id, "upload", 1);
      if (!reservation.allowed || !reservation.reservationId) {
        return quotaErrorResponse(reservation);
      }

      try {
        const prepared = await createPrivateSignedUpload({
          userId: auth.user.id,
          bucket: "uploaded-documents",
          fileName: safeName,
        });
        return Response.json({
          ...prepared,
          reservationId: reservation.reservationId,
        });
      } catch (err) {
        await releaseFeatureUsage(reservation.reservationId, {
          provider: "storage",
          errorCode: "UPLOAD_PREPARE_FAILED",
          status: "refunded",
        });
        return Response.json(
          {
            error:
              err instanceof Error
                ? err.message
                : "Failed to prepare upload target.",
          },
          { status: 503 }
        );
      }
    }

    const admin = getSupabaseAdminClient();
    if (!admin) {
      return Response.json(
        { error: "Storage service is not configured on the server." },
        { status: 503 }
      );
    }

    const { storagePath, reservationId } = parsed.data;
    if (!assertOwnerStoragePath(auth.user.id, storagePath)) {
      return Response.json(
        { error: "You do not have permission to access this storage path." },
        { status: 403 }
      );
    }

    const { data: resRow } = await admin
      .from("usage_reservations")
      .select("id, user_id, feature, status")
      .eq("id", reservationId)
      .maybeSingle();

    if (
      !resRow ||
      resRow.user_id !== auth.user.id ||
      resRow.feature !== "upload" ||
      resRow.status !== "reserved"
    ) {
      return Response.json(
        { error: "Invalid or expired upload reservation." },
        { status: 403 }
      );
    }

    if (parsed.data.action === "abort") {
      await admin.storage.from("uploaded-documents").remove([storagePath]).catch(() => {});
      await releaseFeatureUsage(reservationId, {
        provider: "storage",
        errorCode: "CLIENT_UPLOAD_ABORTED",
        status: "refunded",
      });
      return Response.json({ ok: true });
    }

    // action === "complete"
    try {
      const safeName = sanitizeFileName(parsed.data.fileName);
      const { data: blob, error: dlErr } = await admin.storage
        .from("uploaded-documents")
        .download(storagePath);

      if (dlErr || !blob) {
        throw new Error("Uploaded file could not be retrieved from private storage.");
      }

      const buffer = Buffer.from(await blob.arrayBuffer());
      if (buffer.byteLength <= 0 || buffer.byteLength > MAX_UPLOAD_BYTES) {
        throw new Error("File must be non-empty and at most 10 MB.");
      }

      const extracted = await validateAndExtractFileContent({
        buffer,
        fileName: safeName,
      });

      const stored = await recordExistingPrivateFile({
        userId: auth.user.id,
        bucket: "uploaded-documents",
        storagePath,
        fileName: safeName,
        fileType: extracted.fileType,
        generationType: "upload-analysis",
        fileSize: buffer.byteLength,
      });

      await commitFeatureUsage(reservationId, {
        provider: "storage",
        model: extracted.fileType,
        inputTokens: 0,
        outputTokens: 0,
      });

      return Response.json({
        file: {
          id: stored.id,
          fileName: stored.fileName,
          fileType: stored.fileType,
          fileSize: stored.fileSize,
          signedUrl: stored.signedUrl,
        },
        extraction: {
          characters: extracted.extractedText.length,
          pagesOrSheets: extracted.pagesOrSheets,
          tables: extracted.tables,
          excerpt: extracted.extractedText.slice(0, 1200),
        },
      });
    } catch (err) {
      await admin.storage.from("uploaded-documents").remove([storagePath]).catch(() => {});
      await releaseFeatureUsage(reservationId, {
        provider: "storage",
        errorCode: "UPLOAD_VALIDATION_OR_STORAGE_FAILED",
        status: "refunded",
      });
      const message =
        err instanceof Error ? err.message : "File upload validation failed.";
      return Response.json({ error: message }, { status: 400 });
    }
  }

  // Fallback multipart/form-data upload path (safe for payloads <= 4.5 MB)
  const burst = await checkBurstRateLimit({
    ip: getClientIp(req),
    userId: auth.user.id,
    scope: "file-upload",
  });
  if (!burst.allowed) {
    return Response.json(
      { error: "Too many upload requests. Please pause briefly." },
      { status: 429, headers: { "Retry-After": String(burst.retryAfterSeconds) } }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return Response.json({ error: "Expected multipart/form-data upload." }, { status: 400 });
  }

  const fileEntry = formData.get("file");
  if (!fileEntry || !(fileEntry instanceof File)) {
    return Response.json({ error: "No file provided." }, { status: 400 });
  }

  if (fileEntry.size <= 0 || fileEntry.size > MAX_UPLOAD_BYTES) {
    return Response.json(
      { error: "File must be non-empty and at most 10 MB." },
      { status: 400 }
    );
  }

  const reservation = await reserveFeatureUsage(auth.user.id, "upload", 1);
  if (!reservation.allowed || !reservation.reservationId) {
    return quotaErrorResponse(reservation);
  }

  const reservationId = reservation.reservationId;

  try {
    const arrayBuffer = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const safeName = sanitizeFileName(fileEntry.name);

    const extracted = await validateAndExtractFileContent({
      buffer,
      fileName: safeName,
    });

    const stored = await uploadPrivateFileAndRecord({
      userId: auth.user.id,
      bucket: "uploaded-documents",
      fileName: safeName,
      fileType: extracted.fileType,
      contentType: extracted.contentType,
      generationType: "upload-analysis",
      data: buffer,
    });

    await commitFeatureUsage(reservationId, {
      provider: "storage",
      model: extracted.fileType,
      inputTokens: 0,
      outputTokens: 0,
    });

    return Response.json({
      file: {
        id: stored.id,
        fileName: stored.fileName,
        fileType: stored.fileType,
        fileSize: stored.fileSize,
        signedUrl: stored.signedUrl,
      },
      extraction: {
        characters: extracted.extractedText.length,
        pagesOrSheets: extracted.pagesOrSheets,
        tables: extracted.tables,
        excerpt: extracted.extractedText.slice(0, 1200),
      },
    });
  } catch (err) {
    await releaseFeatureUsage(reservationId, {
      provider: "storage",
      errorCode: "UPLOAD_VALIDATION_OR_STORAGE_FAILED",
      status: "refunded",
    });

    const message =
      err instanceof Error ? err.message : "File upload validation failed.";
    return Response.json({ error: message }, { status: 400 });
  }
}
