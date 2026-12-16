import type {
  BridgeResult,
  TRCPlatformBridge,
  TRCPlayerIdentity,
} from "@/games/trc-danfo";

function stamp<T>(status: BridgeResult<T>["status"], extra: Omit<BridgeResult<T>, "status" | "timestampIso">): BridgeResult<T> {
  return { status, timestampIso: new Date().toISOString(), ...extra };
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  return (await response.json().catch(() => ({}))) as Record<string, unknown>;
}

export function createTrcProductionBridge(player: TRCPlayerIdentity): TRCPlatformBridge {
  return {
    mode: "trc_production",
    adapterLabel: "TRC Supabase session",

    identity: {
      async getCurrentPlayer() {
        return stamp("success", { data: player, isDevelopmentData: false });
      },
      async getPermissions() {
        return stamp("success", { data: player.permissions, isDevelopmentData: false });
      },
    },

    wallet: {
      async getWalletSummary() {
        const response = await fetch("/api/danfo/wallet");
        const body = await readJson(response);
        if (!response.ok) {
          return stamp("failure", {
            isDevelopmentData: false,
            errorCode: "wallet_unavailable",
            errorMessage: String(body.error || "TRC wallet could not be read"),
          });
        }
        return stamp("success", {
          isDevelopmentData: false,
          data: {
            trcCoinBalance: Number(body.trcCoinBalance) || 0,
            currencyLabel: "TRC Coins",
            walletStatus: "read_only",
            note: String(body.note || "Platform wallet is read-only from Danfo."),
          },
        });
      },
      async requestOperation() {
        return stamp("failure", {
          isDevelopmentData: false,
          errorCode: "wallet_boundary",
          errorMessage:
            "Danfo cannot mint or spend TRC Coins from the wallet API. Catalog gifts use /api/gifts/simple; career naira stays in the game ledger.",
        });
      },
    },

    gifting: {
      async getCatalog() {
        const response = await fetch("/api/gifts/catalog");
        const body = await readJson(response);
        if (!response.ok) {
          return stamp("failure", {
            isDevelopmentData: false,
            errorCode: "gift_catalog",
            errorMessage: String(body.error || "Gift catalog unavailable"),
          });
        }
        const items = Array.isArray(body.items) ? body.items : [];
        return stamp("success", {
          isDevelopmentData: false,
          data: items.map((item) => {
            const row = item as { id?: string; title?: string; description?: string; price_trc?: number };
            return {
              id: String(row.id),
              name: String(row.title || "TRC Gift"),
              description: String(row.description || ""),
              costTrcCoins: Number(row.price_trc) || 0,
              iconKey: "vip_commendation" as const,
            };
          }),
        });
      },
      async getEligibleRecipients() {
        const response = await fetch("/api/danfo/recipients");
        const body = await readJson(response);
        if (!response.ok) {
          return stamp("failure", {
            isDevelopmentData: false,
            errorCode: "recipients",
            errorMessage: String(body.error || "Could not load TRC members"),
          });
        }
        const recipients = Array.isArray(body.recipients) ? body.recipients : [];
        return stamp("success", {
          isDevelopmentData: false,
          data: recipients.map((row) => {
            const person = row as { id?: string; username?: string; display_name?: string };
            return {
              playerId: String(person.id),
              displayName: String(person.display_name || person.username || "TRC member"),
              username: String(person.username || ""),
              currentDistrict: "TRC",
              online: false,
            };
          }),
        });
      },
      async sendGift(params) {
        const catalog = await fetch("/api/gifts/catalog");
        const catalogBody = await readJson(catalog);
        const items = Array.isArray(catalogBody.items) ? catalogBody.items : [];
        const match = items.find((item) => String((item as { id?: string }).id) === params.giftId) as
          | { title?: string; price_trc?: number }
          | undefined;
        if (!match) {
          return stamp("failure", {
            isDevelopmentData: false,
            errorCode: "unknown_gift",
            errorMessage: "That gift is not in the TRC catalog.",
          });
        }
        const response = await fetch("/api/gifts/simple", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            giftItemId: params.giftId,
            recipientUserId: params.recipientId,
            contextType: "trc_danfo",
            contextId: params.recipientId,
            idempotencyKey: params.idempotencyKey,
          }),
        });
        const body = await readJson(response);
        if (!response.ok) {
          return stamp("failure", {
            isDevelopmentData: false,
            errorCode: "gift_rejected",
            errorMessage: String(body.error || "TRC rejected the gift"),
          });
        }
        const gift = (body.gift || {}) as {
          gift_id?: string;
          item_title?: string;
          price_trc?: number;
        };
        return stamp("success", {
          isDevelopmentData: false,
          data: {
            giftTransactionId: String(gift.gift_id || params.idempotencyKey),
            recipientId: params.recipientId,
            recipientName: String(params.recipientName || params.recipientId),
            giftId: params.giftId,
            giftName: String(gift.item_title || match.title || "TRC Gift"),
            costTrcCoins: Number(gift.price_trc ?? match.price_trc) || 0,
            sentAtIso: new Date().toISOString(),
            status: "confirmed",
            isDevelopmentData: false,
          },
        });
      },
      async getGiftHistory() {
        const [response, catalogResponse] = await Promise.all([
          fetch("/api/gifts/history"),
          fetch("/api/gifts/catalog"),
        ]);
        const body = await readJson(response);
        if (!response.ok) {
          return stamp("failure", {
            isDevelopmentData: false,
            errorCode: "gift_history",
            errorMessage: String(body.error || "Gift history unavailable"),
          });
        }
        const catalogBody = await readJson(catalogResponse);
        const titles = new Map<string, string>();
        if (catalogResponse.ok && Array.isArray(catalogBody.items)) {
          for (const item of catalogBody.items) {
            const row = item as { id?: string; title?: string };
            if (row.id) titles.set(String(row.id), String(row.title || "TRC Gift"));
          }
        }
        const gifts = Array.isArray(body.gifts) ? body.gifts : [];
        return stamp("success", {
          isDevelopmentData: false,
          data: gifts.map((row) => {
            const gift = row as {
              id?: string;
              beneficiary_profile_id?: string;
              gross_amount?: number;
              created_at?: string;
              status?: string;
              simple_gift_item_id?: string | null;
              recipient?: { display_name?: string; username?: string } | null;
            };
            const delivered = gift.status === "confirmed" || gift.status === "delivered";
            return {
              giftTransactionId: String(gift.id),
              recipientId: String(gift.beneficiary_profile_id || ""),
              recipientName: String(gift.recipient?.display_name || gift.recipient?.username || "TRC member"),
              giftId: String(gift.simple_gift_item_id || gift.id),
              giftName: titles.get(String(gift.simple_gift_item_id || "")) || "TRC Gift",
              costTrcCoins: Number(gift.gross_amount) || 0,
              sentAtIso: String(gift.created_at || new Date().toISOString()),
              status: delivered ? "confirmed" as const : "pending" as const,
              isDevelopmentData: false,
            };
          }),
        });
      },
    },

    progression: {
      async submitSeasonResult(params) {
        const response = await fetch("/api/danfo/rankings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(params),
        });
        const body = await readJson(response);
        if (!response.ok) {
          const migration = body.code === "MIGRATION_REQUIRED";
          return stamp("failure", {
            isDevelopmentData: false,
            errorCode: migration ? "MIGRATION_REQUIRED" : "ranking_unavailable",
            errorMessage: String(
              body.error || "Danfo season table is not available until the migration is applied",
            ),
          });
        }
        return stamp("success", { isDevelopmentData: false, data: { accepted: true } });
      },
      async getProfitRankings(seasonNumber) {
        const response = await fetch(`/api/danfo/rankings?season=${seasonNumber}`);
        const body = await readJson(response);
        if (!response.ok) {
          const migration = body.code === "MIGRATION_REQUIRED";
          return stamp("failure", {
            isDevelopmentData: false,
            errorCode: migration ? "MIGRATION_REQUIRED" : "ranking_unavailable",
            errorMessage: String(body.error || "Danfo rankings are not available yet"),
          });
        }
        const rows = Array.isArray(body.rows) ? body.rows : [];
        return stamp("success", {
          isDevelopmentData: false,
          data: rows.map((row, index) => {
            const entry = row as {
              player_id?: string;
              display_name?: string;
              season_number?: number;
              net_profit_naira?: number;
              gross_revenue_naira?: number;
              operating_expenses_naira?: number;
              completed_trips?: number;
              primary_vehicle?: "keke_napep" | "white_korope" | "yellow_danfo" | "lagos_transit";
            };
            return {
              rank: index + 1,
              playerId: String(entry.player_id),
              displayName: String(entry.display_name || "Driver"),
              seasonNumber: Number(entry.season_number) || seasonNumber,
              netProfitNaira: Number(entry.net_profit_naira) || 0,
              grossRevenueNaira: Number(entry.gross_revenue_naira) || 0,
              operatingExpensesNaira: Number(entry.operating_expenses_naira) || 0,
              completedTrips: Number(entry.completed_trips) || 0,
              primaryVehicle: entry.primary_vehicle || "keke_napep",
              isCurrentPlayer: entry.player_id === player.playerId,
              isDevelopmentData: false,
            };
          }),
        });
      },
    },

    competition: {
      async getHistory() {
        return stamp("success", { isDevelopmentData: true, data: [] });
      },
      async submitMatchResult(record) {
        return stamp("success", {
          isDevelopmentData: true,
          data: {
            ...record,
            matchId: `local_${Date.now().toString(36)}`,
            playedAtIso: new Date().toISOString(),
            isLocalSimulation: true,
          },
        });
      },
    },

    spectator: {
      async listAvailableSessions() {
        return stamp("success", { isDevelopmentData: true, data: [] });
      },
      async joinSession() {
        return stamp("failure", {
          isDevelopmentData: true,
          errorCode: "no_live_session",
          errorMessage: "There is no live TRC spectator stream. The in-game camera follows local traffic only.",
        });
      },
      async leaveSession() {
        return stamp("success", { isDevelopmentData: true, data: { exited: true } });
      },
    },

    persistence: {
      async loadCareer() {
        const response = await fetch("/api/danfo/career");
        const body = await readJson(response);
        if (!response.ok) {
          const migration = body.code === "MIGRATION_REQUIRED";
          return stamp("failure", {
            isDevelopmentData: false,
            errorCode: migration ? "MIGRATION_REQUIRED" : "career_load",
            errorMessage: String(
              body.error ||
                (migration
                  ? "Apply 20261307_trc_danfo_career.sql before TRC can load a Danfo career"
                  : "Career could not be loaded from TRC"),
            ),
          });
        }
        return stamp("success", {
          isDevelopmentData: false,
          data: (body.save as never) ?? null,
        });
      },
      async saveCareer(save) {
        const response = await fetch("/api/danfo/career", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ save }),
        });
        const body = await readJson(response);
        if (!response.ok) {
          const migration = body.code === "MIGRATION_REQUIRED";
          return stamp("failure", {
            isDevelopmentData: false,
            errorCode: migration ? "MIGRATION_REQUIRED" : "career_save",
            errorMessage: String(
              body.error ||
                "Apply the Danfo career migration before cloud save will succeed",
            ),
          });
        }
        return stamp("success", {
          isDevelopmentData: false,
          data: { savedAtIso: String(body.savedAtIso || new Date().toISOString()) },
        });
      },
      async syncSettings() {
        return stamp("success", { isDevelopmentData: false, data: { synced: true } });
      },
    },

    advertising: {
      async getActiveCampaigns() {
        return stamp("success", { isDevelopmentData: true, data: [] });
      },
      async submitCampaignBooking() {
        return stamp("failure", {
          isDevelopmentData: false,
          errorCode: "ads_unconfirmed",
          errorMessage: "Billboard booking is not paid until the TRC advertising service confirms it.",
        });
      },
      async reportImpressions() {
        return stamp("success", { isDevelopmentData: true, data: { recorded: false } });
      },
    },
  };
}
