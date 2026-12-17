import { DiscoveryView } from "@/components/connections/DiscoveryView";
import { ActivitiesPanel } from "@/components/connections/RequestsHub";

export default function FriendsPage() {
  return (
    <div className="space-y-6">
      <DiscoveryView pillar="friends" />
      <ActivitiesPanel />
    </div>
  );
}
