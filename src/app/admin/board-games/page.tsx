import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminBoardGamesDeskClient } from "@/components/admin/AdminBoardGamesDeskClient";

export const dynamic = "force-dynamic";

export default async function AdminBoardGamesPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/board-games"
      eyebrow="Operations · Board games"
      title="Scrabble and Checkers"
      description="Enable each game, review the fixed 10% house commission, and manage buy-ins, live tables, disputes, and suspensions."
    >
      <AdminBoardGamesDeskClient />
    </AdminDeskShell>
  );
}
