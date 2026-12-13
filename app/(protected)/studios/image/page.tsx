import { ImageStudioClient } from "@/components/studios/ImageStudioClient";
import { requirePageUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function ImageStudioPage() {
  await requirePageUser("/studios/image");
  return <ImageStudioClient />;
}
