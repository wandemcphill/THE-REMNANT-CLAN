/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { ConnectionsProvider } from "@/components/connections/ConnectionsProvider";

let mockPathname = "/connections";
let mockSearch = "";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const PUBLIC_PREVIEW_FIXTURE = {
  ok: true,
  enabled: true,
  stats: {
    publicEventsCount: 1,
    publicRequestsCount: 0,
    publicActivitiesCount: 1,
    supportedCitiesCount: 1,
  },
  livePublicEvents: [],
  livePublicRequests: [],
  livePublicActivities: [],
  sampleCards: {
    love: [
      {
        id: "sample-love-1",
        title: "Sample profile — Amina",
        subtitle: "28 · Intentions & hobbies",
        city: "Lagos",
        badges: ["Sample only", "Discoverable"],
        summary: "Representative Love discovery card.",
        sampleLabel: "Sample profile — demonstration only",
      },
    ],
    events: [],
    requests: [],
    friends: [],
    nikah: [],
    introductions: [],
    blueprint: [],
  },
};

describe("ConnectionsProvider guest discovery experience", () => {
  beforeEach(() => {
    mockPathname = "/connections";
    mockSearch = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/connections/public")) {
          return new Response(JSON.stringify(PUBLIC_PREVIEW_FIXTURE), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        if (url.includes("/api/connections/me")) {
          return new Response(
            JSON.stringify({
              activated: false,
              accountRole: "member",
              ageStatus: { attested: true, isAdult: false, state: "verified_underage" },
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        if (url.includes("/api/connections/config")) {
          return new Response(
            JSON.stringify({ countries: [], categories: { request: [], friendship: [] } }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        return new Response("{}", { status: 404 });
      })
    );
  });

  it("renders public Connections product discovery with 7 section previews and preserved ?next auth links", async () => {
    render(
      <ConnectionsProvider signedIn={false}>
        <div>Private Member Area</div>
      </ConnectionsProvider>
    );

    expect(screen.queryByText("Private Member Area")).toBeNull();
    expect(screen.getByTestId("connections-preview-home")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /Connections previews/i })).toBeInTheDocument();

    for (const label of ["Love", "Friends", "Requests", "Events", "Nikah", "Introductions", "Blueprint"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }

    const signIn = screen.getByRole("link", { name: /Sign in to continue/i });
    expect(signIn).toHaveAttribute("href", "/auth?mode=login&next=%2Fconnections");

    const createAccount = screen.getByRole("link", { name: /Create free account/i });
    expect(createAccount).toHaveAttribute("href", "/auth?mode=register&next=%2Fconnections");

    await waitFor(() => {
      expect(screen.getByText(/Sample profile — Amina/i)).toBeInTheDocument();
    });
  });

  it("preserves full section route and query string in ?next return URL", () => {
    mockPathname = "/connections/events";
    mockSearch = "when=weekend";

    render(
      <ConnectionsProvider signedIn={false}>
        <div>Private Member Area</div>
      </ConnectionsProvider>
    );

    expect(screen.getByTestId("connections-preview-events")).toBeInTheDocument();
    const signIn = screen.getByRole("link", { name: /Sign in to continue/i });
    expect(signIn).toHaveAttribute(
      "href",
      "/auth?mode=login&next=%2Fconnections%2Fevents%3Fwhen%3Dweekend"
    );
  });

  it("blocks underage signed-in accounts from activating Connections while keeping previews open", async () => {
    mockPathname = "/connections/love";

    render(
      <ConnectionsProvider signedIn={true}>
        <div>Private Member Area</div>
      </ConnectionsProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByText(/This section is for adults aged 18 and over\. Previews stay open to you\./i)
      ).toBeInTheDocument();
    });
    expect(screen.queryByText("Private Member Area")).toBeNull();
  });

  it("keeps public Connections previews visible when Connections is disabled (503) for a signed-in user", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/connections/public")) {
          return new Response(JSON.stringify(PUBLIC_PREVIEW_FIXTURE), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(
          JSON.stringify({ ok: false, code: "unavailable", error: "TRC Connections is not enabled on this deployment." }),
          { status: 503, headers: { "content-type": "application/json" } },
        );
      }),
    );

    render(
      <ConnectionsProvider signedIn={true}>
        <div>Private Member Area</div>
      </ConnectionsProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/TRC Connections is not open yet/i)).toBeInTheDocument();
    });
    expect(screen.getByTestId("connections-preview-home")).toBeInTheDocument();
    expect(screen.queryByText("Private Member Area")).toBeNull();
  });
});
