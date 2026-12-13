import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/dashboard/DashboardClient";
import { requirePageUser } from "@/lib/auth/session";
import { getUserDashboardSummary } from "@/lib/quota/summary";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requirePageUser("/dashboard");
  const summary = await getUserDashboardSummary(user.id);

  if (!summary) {
    redirect("/account");
  }

  return <DashboardClient initialSummary={summary} />;
}
