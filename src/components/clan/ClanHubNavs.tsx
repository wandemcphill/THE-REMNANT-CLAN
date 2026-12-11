"use client";

import { HubTabs, type HubTabItem } from "@/components/ui/HubTabs";

const DIRECTORY_TABS: readonly HubTabItem[] = [
  { id: "members", label: "Members & Diaspora", href: "/directory" },
  { id: "gifters", label: "Top Gifters", href: "/gifters" },
  { id: "subscribers", label: "Subscribers", href: "/subscribers" },
  { id: "partners", label: "Partners & Sponsors", href: "/partners" },
  { id: "affiliates", label: "Affiliates", href: "/affiliates" },
  { id: "birthdays", label: "Birthdays", href: "/birthdays" },
];

export type DirectoryHubTabId =
  | "members"
  | "gifters"
  | "subscribers"
  | "partners"
  | "affiliates"
  | "birthdays";

export function DirectoryHubNav({
  activeTab,
}: {
  activeTab: DirectoryHubTabId;
}) {
  return (
    <div className="mb-5">
      <HubTabs
        tabs={DIRECTORY_TABS}
        activeId={activeTab}
        ariaLabel="Clan Directory & Pillars"
      />
    </div>
  );
}

const MEDIA_TABS: readonly HubTabItem[] = [
  { id: "trailers", label: "Movie Trailers", href: "/trailers" },
  { id: "albums", label: "Albums & Clips", href: "/albums" },
  { id: "recap", label: "Nightly Recap", href: "/recap" },
];

export function MediaHubNav({
  activeTab,
}: {
  activeTab: "trailers" | "albums" | "recap";
}) {
  return (
    <div className="mb-5">
      <HubTabs
        tabs={MEDIA_TABS}
        activeId={activeTab}
        ariaLabel="Clan Media & Cinema"
      />
    </div>
  );
}

const SUPPORT_TABS: readonly HubTabItem[] = [
  { id: "clinic", label: "Coach Clinic", href: "/clinic" },
  { id: "tutorials", label: "TikTok Academy", href: "/tutorials" },
  { id: "help", label: "Help Segment", href: "/help" },
];

export function SupportHubNav({
  activeTab,
}: {
  activeTab: "clinic" | "tutorials" | "help";
}) {
  return (
    <div className="mb-5">
      <HubTabs
        tabs={SUPPORT_TABS}
        activeId={activeTab}
        ariaLabel="Creator Support & Academy"
      />
    </div>
  );
}
