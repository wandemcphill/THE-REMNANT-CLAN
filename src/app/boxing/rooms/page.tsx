import { PageFrame } from "@/components/layout/PageChrome";
import { BoxingRoomsClient } from "@/components/boxing/BoxingRoomsClient";

export const dynamic = "force-dynamic";

export default function BoxingRoomsPage() {
  return (
    <PageFrame width="wide">
      <BoxingRoomsClient />
    </PageFrame>
  );
}
