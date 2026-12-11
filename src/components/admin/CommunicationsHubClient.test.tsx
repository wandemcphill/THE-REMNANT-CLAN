/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  CommunicationsHubClient,
  type CommOverview,
} from "@/components/admin/CommunicationsHubClient";

const rpcMock = vi.fn();

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    rpc: rpcMock,
  }),
}));

const BASE_OVERVIEW: CommOverview = {
  counts: { pending: 3, sent: 4, failed: 1, suppressed: 0 },
  due_now: 2,
  stuck_processing: 1,
  test_mode: true,
  daily_budget_minor: 5000,
  spent_today_minor: 100,
  max_per_user_per_day: 3,
  quiet_start: "22:00:00",
  quiet_end: "07:00:00",
  quiet_timezone: "Africa/Lagos",
  allowlist_count: 1,
  test_allowlist: ["11111111-1111-4111-8111-111111111111"],
  worker_url: "https://trc.example/api/communications/worker",
  rate_card: [
    { channel: "sms", category: "competition_raffle", cost_minor: 500 },
  ],
  top_errors: [{ error: "SMS provider unreachable", count: 2 }],
};

describe("CommunicationsHubClient worker console & outbox inspector", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    rpcMock.mockImplementation(async (fn: string) => {
      if (fn === "trc_comm_admin_list_outbox") {
        return {
          data: [
            {
              id: "msg-failed-1",
              recipient_user_id: "22222222-2222-4222-8222-222222222222",
              recipient_username: "member_a",
              event_type: "platform_live",
              category: "live_alerts",
              channel: "push",
              template_key: "trc_host_live",
              title: "Mumcy is live",
              link_url: "/live",
              status: "failed",
              is_test: false,
              attempt_count: 2,
              permanent_failure: false,
              last_error: "vapid timeout",
              created_at: "2026-12-11T10:00:00.000Z",
            },
          ],
          error: null,
        };
      }
      if (fn === "trc_comm_admin_overview") {
        return { data: BASE_OVERVIEW, error: null };
      }
      if (fn === "trc_comm_requeue_message") {
        return { data: { ok: true, requeued: true }, error: null };
      }
      if (fn === "trc_comm_update_settings") {
        return { data: { ok: true }, error: null };
      }
      if (fn === "trc_comm_install_scheduler") {
        return { data: { installed: true, http_ready: false }, error: null };
      }
      return { data: {}, error: null };
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/communications/worker") && init?.method === "GET") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              env: {
                serviceRoleConfigured: true,
                workerSecretConfigured: true,
                otpPepperConfigured: true,
                whatsappConfigured: false,
                smsTermiiConfigured: true,
                smsAfricasTalkingConfigured: false,
                emailResendConfigured: true,
                webPushServerConfigured: true,
                webPushClientKeyMatches: true,
              },
              scheduler: {
                pg_cron: true,
                pg_net: false,
                vault_available: true,
                vault_secret_present: true,
                worker_url_set: true,
                jobs: [{ jobname: "trc_comm_worker_tick", schedule: "*/2 * * * *", active: true }],
              },
            }),
          };
        }
        if (url.includes("/api/communications/worker") && init?.method === "POST") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              claimed: 2,
              results: [
                { id: "m1", status: "accepted" },
                { id: "m2", status: "failed" },
              ],
            }),
          };
        }
        if (url.includes("/api/communications/reminders") && init?.method === "POST") {
          return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, result: { enqueued: 3 } }),
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      })
    );
  });

  it("loads readiness pills, runs the outbox worker, triggers reminders, and requeues a failed outbox row", async () => {
    const user = userEvent.setup();
    render(
      <CommunicationsHubClient
        initial={BASE_OVERVIEW}
        viewerUserId="33333333-3333-4333-8333-333333333333"
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/Outbox worker & readiness/i)).toBeInTheDocument();
      expect(screen.getByText(/trc_comm_worker_tick/i)).toBeInTheDocument();
      expect(screen.getByText(/vapid timeout/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /run worker now/i }));
    await waitFor(() => {
      expect(screen.getByText(/accepted=1, failed=1/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /enqueue due reminders/i }));
    await waitFor(() => {
      expect(
        vi
          .mocked(fetch)
          .mock.calls.some(
            ([u, init]) =>
              String(u).includes("/api/communications/reminders") &&
              (init as RequestInit | undefined)?.method === "POST"
          )
      ).toBe(true);
    });

    const requeueBtn = screen.getByRole("button", { name: /^requeue$/i });
    await user.click(requeueBtn);
    await waitFor(() => {
      expect(rpcMock).toHaveBeenCalledWith("trc_comm_requeue_message", {
        p_id: "msg-failed-1",
      });
    });
  });

  it("shows warning tone when pg_net is missing (http_ready=false) after saving safeguards", async () => {
    const user = userEvent.setup();
    render(
      <CommunicationsHubClient
        initial={BASE_OVERVIEW}
        viewerUserId="33333333-3333-4333-8333-333333333333"
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/Outbox worker & readiness/i)).toBeInTheDocument();
    });

    const saveBtn = screen.getByRole("button", { name: /save safeguards/i });
    await user.click(saveBtn);

    await waitFor(() => {
      expect(rpcMock).toHaveBeenCalledWith(
        "trc_comm_update_settings",
        expect.objectContaining({
          p_patch: expect.objectContaining({
            quiet_start: "22:00",
            quiet_end: "07:00",
            quiet_timezone: "Africa/Lagos",
          }),
        })
      );
      expect(screen.getByText(/pg_net is not enabled/i)).toBeInTheDocument();
    });
  });
});
