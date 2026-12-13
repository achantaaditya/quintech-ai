import { z } from "zod";
import { requireApiUser } from "@/lib/auth/session";
import { deleteOwnedStoredFile } from "@/lib/files/storage";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return Response.json({ error: "Invalid file id." }, { status: 400 });
  }

  const result = await deleteOwnedStoredFile({
    userId: auth.user.id,
    fileId: id,
  });

  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }

  return Response.json({ ok: true });
}
