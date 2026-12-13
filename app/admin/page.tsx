import { AdminClient } from "@/components/admin/AdminClient";
import { requireAdminPage } from "@/lib/auth/admin";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const { role } = await requireAdminPage();
  return <AdminClient adminRole={role} />;
}
