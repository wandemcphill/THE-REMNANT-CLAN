import { DropZoneEntryClient } from "@/components/arena/DropZoneEntryClient";
import { PageFrame } from "@/components/layout/PageChrome";
import { getServerAuthUser } from "@/lib/supabase/server";

export const metadata = {
  title: "Drop Zone Quiz | The Remnant Clan",
  description:
    "Answer questions to earn coin pushes, pass missed questions to your opponent, and collect the most coins in TRC Drop Zone Quiz.",
};

export default async function DropZoneQuizPage() {
  const user = await getServerAuthUser();
  return (
    <PageFrame width="wide">
      <DropZoneEntryClient isAuthenticated={Boolean(user)} />
    </PageFrame>
  );
}
