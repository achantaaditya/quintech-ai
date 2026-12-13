import { requireApiUser } from "@/lib/auth/session";
import { getUserDashboardSummary } from "@/lib/quota/summary";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const summary = await getUserDashboardSummary(auth.user.id);
  if (!summary) {
    return Response.json(
      { error: "Dashboard service unavailable." },
      { status: 503 }
    );
  }

  return Response.json(summary);
}
