import { DropZoneEntryClient } from "@/components/arena/DropZoneEntryClient";
import { PageFrame } from "@/components/layout/PageChrome";
import { getServerAuthUser } from "@/lib/supabase/server";

export const metadata = {
  title: "Drop Zone | TRC Arena",
  description: "Play the TRC Arena coin pusher against friends or the computer, or watch a live match.",
};

export default async function DropZonePage() {
  const user = await getServerAuthUser();
  return (
    <PageFrame width="wide">
      <DropZoneEntryClient isAuthenticated={Boolean(user)} />
    </PageFrame>
  );
}
