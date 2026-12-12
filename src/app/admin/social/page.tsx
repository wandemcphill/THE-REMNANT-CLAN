import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminSocialDeskClient } from "@/components/admin/AdminSocialDeskClient";

export const dynamic = "force-dynamic";

export default async function AdminSocialPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/social"
      eyebrow="Operations · Social Trust"
      title="Profiles, Photos & Follower Integrity"
      description="Review uploaded profile photo reports, follower milestones and community growth watchlists."
    >
      <AdminSocialDeskClient />
    </AdminDeskShell>
  );
}
