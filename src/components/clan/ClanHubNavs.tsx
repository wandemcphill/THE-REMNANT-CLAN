"use client";

import { HubTabs, type HubTabItem } from "@/components/ui/HubTabs";

const DIRECTORY_TABS: readonly HubTabItem[] = [
  { id: "members", label: "All Members", href: "/directory" },
  { id: "gifters", label: "Top Gifters", href: "/gifters" },
  { id: "subscribers", label: "Subscribers", href: "/subscribers" },
  { id: "partners", label: "Sponsors", href: "/partners" },
  { id: "affiliates", label: "Partners", href: "/affiliates" },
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
        ariaLabel="Members & Hubs"
      />
    </div>
  );
}

const MEDIA_TABS: readonly HubTabItem[] = [
  { id: "trailers", label: "Movie Trailers", href: "/trailers" },
  { id: "albums", label: "Photos & Clips", href: "/albums" },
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
        ariaLabel="Videos & Photos"
      />
    </div>
  );
}

const SUPPORT_TABS: readonly HubTabItem[] = [
  { id: "clinic", label: "Creator Coaching", href: "/clinic" },
  { id: "tutorials", label: "TikTok Guides", href: "/tutorials" },
  { id: "help", label: "Community Help", href: "/help" },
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
        ariaLabel="Help & Guides"
      />
    </div>
  );
}
