import { requireApiUser } from "@/lib/auth/session";
import {
  MAX_UPLOAD_BYTES,
  validateAndExtractFileContent,
} from "@/lib/files/extract";
import {
  createOwnedSignedDownloadUrl,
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
export const dynamic = "force-dynamic";

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local-client";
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
