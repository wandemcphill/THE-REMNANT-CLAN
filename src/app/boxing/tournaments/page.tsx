import { PageFrame } from "@/components/layout/PageChrome";
import { BoxingTournamentsClient } from "@/components/boxing/BoxingTournamentsClient";

export const dynamic = "force-dynamic";

export default function BoxingTournamentsPage() {
  return (
    <PageFrame width="wide">
      <BoxingTournamentsClient />
    </PageFrame>
  );
}
