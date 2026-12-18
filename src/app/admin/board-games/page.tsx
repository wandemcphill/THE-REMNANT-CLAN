import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminBoardGamesDeskClient } from "@/components/admin/AdminBoardGamesDeskClient";

export const dynamic = "force-dynamic";

export default async function AdminBoardGamesPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/board-games"
      eyebrow="Operations · Board games"
      title="Scrabble and Checkers"
      description="Enable each game, set the house commission, and review live tables, disputes, and suspensions."
    >
      <AdminBoardGamesDeskClient />
    </AdminDeskShell>
  );
}
