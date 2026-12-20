import { PageFrame } from "@/components/layout/PageChrome";
import { HeavyweightChampionshipClient } from "@/components/boxing/HeavyweightChampionshipClient";

export const dynamic = "force-dynamic";

export default function HeavyweightChampionshipPage() {
  return (
    <PageFrame width="wide">
      <HeavyweightChampionshipClient />
    </PageFrame>
  );
}
