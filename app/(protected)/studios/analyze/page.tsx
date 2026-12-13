import { FileAnalysisClient } from "@/components/studios/FileAnalysisClient";
import { requirePageUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function FileAnalysisPage() {
  await requirePageUser("/studios/analyze");
  return <FileAnalysisClient />;
}
