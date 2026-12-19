import { PageFrame } from "@/components/layout/PageChrome";
import { FightRequestsBoardClient } from "@/components/boxing/FightRequestsBoardClient";

export const dynamic = "force-dynamic";

export default function BoxingRequestsPage() {
  return (
    <PageFrame width="wide">
      <FightRequestsBoardClient />
    </PageFrame>
  );
}
