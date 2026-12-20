import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { QuizArenaAdminClient } from "@/components/admin/QuizArenaAdminClient";

export const dynamic = "force-dynamic";

export default async function AdminQuizArenaPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/quiz-arena"
      eyebrow="Operations · TRC QUIZ ARENA"
      title="QUIZ ARENA Operations"
      description="Tournament governance, platform commission bps, escrow & prize liability metrics, disputes and settlement holds, and official cosmetic grants."
    >
      <QuizArenaAdminClient />
    </AdminDeskShell>
  );
}
