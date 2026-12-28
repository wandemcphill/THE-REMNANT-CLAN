import { PageFrame } from "@/components/layout/PageChrome";
import { BoxingExhibitionClient } from "@/components/boxing/BoxingExhibitionClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "TRC Boxing Exhibition | The Remnant Clan",
  description: "Play a free 3D exhibition sparring bout inside the TRC Championship Boxing Arena.",
};

export default function BoxingExhibitionPage() {
  return (
    <PageFrame width="wide">
      <BoxingExhibitionClient />
    </PageFrame>
  );
}
