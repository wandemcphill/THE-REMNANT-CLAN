import type { Metadata } from "next";
import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminAgeAttestationDeskClient } from "@/components/admin/AdminAgeAttestationDeskClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Age Attestation Reconciliation · TRC Admin",
  robots: { index: false, follow: false },
};

export default function AdminAgeAttestationPage() {
  return (
    <AdminDeskShell
      eyebrow="Admin"
      title="Central Age Attestation & Reconciliation"
      description="Audited staff review desk for conflicting legacy date-of-birth records across Connections and JAPA."
      nextPath="/admin/age-attestation"
    >
      <AdminAgeAttestationDeskClient />
    </AdminDeskShell>
  );
}
