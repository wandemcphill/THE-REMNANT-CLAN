import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminStickersDeskClient } from "@/components/admin/AdminStickersDeskClient";

export const dynamic = "force-dynamic";

export default async function AdminStickersPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/stickers"
      eyebrow="Operations · Culture & Commerce"
      title="Stickers, Native Verification & Gifts"
      description="Verify Nigerian slang definitions, manage sticker pack pricing/gifting and control appreciation gift availability."
    >
      <AdminStickersDeskClient />
    </AdminDeskShell>
  );
}
