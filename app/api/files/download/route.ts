import { z } from "zod";
import { requireApiUser } from "@/lib/auth/session";
import { createOwnedSignedDownloadUrl } from "@/lib/files/storage";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

export async function GET(req: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(req.url);
  const fileId = searchParams.get("id");
  const shouldRedirect = searchParams.get("redirect") === "1";

  if (!fileId || !idSchema.safeParse(fileId).success) {
    return Response.json({ error: "Invalid or missing file id." }, { status: 400 });
  }

  const result = await createOwnedSignedDownloadUrl({
    userId: auth.user.id,
    fileId,
  });

  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }

  if (shouldRedirect) {
    return Response.redirect(result.url, 302);
  }

  return Response.json({
    url: result.url,
    fileName: result.fileName,
    fileType: result.fileType,
    expiresInSeconds: result.expiresInSeconds,
  });
}
