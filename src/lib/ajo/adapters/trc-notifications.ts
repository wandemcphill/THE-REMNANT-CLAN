import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  NotificationCategory,
  type AjoNotification,
  type NotificationPreferences,
} from "../types";
import type { INotificationAdapter } from "./types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function categoryEnabled(
  prefs: NotificationPreferences,
  cat: NotificationCategory
): boolean {
  switch (cat) {
    case NotificationCategory.CONTRIBUTIONS:
      return prefs.contributions;
    case NotificationCategory.PAYOUTS:
      return prefs.payouts;
    case NotificationCategory.SWAPS_AND_FLEX:
    case NotificationCategory.DEFERRALS:
      return prefs.swapsAndFlex;
    case NotificationCategory.TRUST_AND_RESTRICTIONS:
    case NotificationCategory.APPEALS:
      return prefs.trustAndAppeals;
    case NotificationCategory.ROOM_LIFECYCLE:
    case NotificationCategory.RESCUE_SEAT:
    case NotificationCategory.RENEWAL:
      return prefs.roomActivity;
  }
}

export class TrcProductionNotificationAdapter implements INotificationAdapter {
  private db() {
    return createServiceRoleClient();
  }

  async getPreferences(userId: string): Promise<NotificationPreferences> {
    const db = this.db();
    if (!db) {
      return {
        userId,
        contributions: true,
        payouts: true,
        swapsAndFlex: true,
        roomActivity: true,
        trustAndAppeals: true,
      };
    }

    const { data } = await db
      .from("ajo_notification_preferences")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    const row = data as {
      collection_reminders?: boolean;
      swap_and_flex_alerts?: boolean;
      rescue_seat_alerts?: boolean;
      renewal_alerts?: boolean;
      in_app_enabled?: boolean;
    } | null;

    if (!row) {
      return {
        userId,
        contributions: true,
        payouts: true,
        swapsAndFlex: true,
        roomActivity: true,
        trustAndAppeals: true,
      };
    }

    return {
      userId,
      contributions: row.collection_reminders ?? true,
      payouts: row.in_app_enabled ?? true,
      swapsAndFlex: row.swap_and_flex_alerts ?? true,
      roomActivity:
        (row.rescue_seat_alerts ?? true) || (row.renewal_alerts ?? true),
      trustAndAppeals: row.in_app_enabled ?? true,
    };
  }

  async updatePreferences(
    userId: string,
    patch: Partial<Omit<NotificationPreferences, "userId">>
  ): Promise<NotificationPreferences> {
    const current = await this.getPreferences(userId);
    const next = { ...current, ...patch };
    const db = this.db();
    if (db) {
      await db.from("ajo_notification_preferences").upsert(
        {
          user_id: userId,
          in_app_enabled: next.payouts || next.trustAndAppeals,
          collection_reminders: next.contributions,
          swap_and_flex_alerts: next.swapsAndFlex,
          rescue_seat_alerts: next.roomActivity,
          renewal_alerts: next.roomActivity,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );
    }
    return next;
  }

  async dispatch(params: {
    userId: string;
    actorUserId?: string | null;
    roomId: string | null;
    cycleNumber?: number | null;
    category: NotificationCategory;
    title: string;
    body: string;
    idempotencyKey?: string;
  }): Promise<AjoNotification | null> {
    const prefs = await this.getPreferences(params.userId);
    const isCriticalCompliance =
      params.category === NotificationCategory.TRUST_AND_RESTRICTIONS ||
      params.category === NotificationCategory.CONTRIBUTIONS;

    if (!isCriticalCompliance && !categoryEnabled(prefs, params.category)) {
      return null;
    }

    const db = this.db();
    const createdAt = new Date().toISOString();
    const actionUrl = params.roomId ? `/ajo/rooms/${params.roomId}` : "/ajo";

    if (!db) return null;

    const { data: inserted } = await db
      .from("ajo_notifications")
      .insert({
        user_id: params.userId,
        type: params.category,
        title: params.title,
        body: params.body,
        room_id: params.roomId && UUID_RE.test(params.roomId) ? params.roomId : null,
        cycle_number: params.cycleNumber ?? null,
        action_url: actionUrl,
        created_at: createdAt,
      })
      .select("id")
      .maybeSingle();

    const idem =
      params.idempotencyKey ||
      `ajo:${params.category}:${params.roomId ?? "global"}:${params.userId}:${Date.now()}:${Math.random()
        .toString(36)
        .slice(2, 8)}`;

    // Deliver onto TRC platform notification inbox & badge via public.trc_notify
    await db
      .rpc("trc_notify", {
        p_recipient: params.userId,
        p_actor: params.actorUserId && UUID_RE.test(params.actorUserId) ? params.actorUserId : null,
        p_kind: "ajo",
        p_title: params.title,
        p_body: params.body,
        p_context_type: "ajo_room",
        p_context_id: params.roomId && UUID_RE.test(params.roomId) ? params.roomId : null,
        p_payload: {
          url: actionUrl,
          category: params.category,
          roomId: params.roomId,
          cycleNumber: params.cycleNumber ?? null,
        },
        p_idempotency_key: idem,
      })
      .then(() => undefined, () => undefined);

    return {
      id: (inserted as { id?: string } | null)?.id ?? idem,
      userId: params.userId,
      roomId: params.roomId,
      cycleNumber: params.cycleNumber ?? null,
      category: params.category,
      title: params.title,
      body: params.body,
      read: false,
      createdAt,
    };
  }

  async listForUser(userId: string): Promise<AjoNotification[]> {
    const db = this.db();
    if (!db) return [];
    const { data } = await db
      .from("ajo_notifications")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(80);

    return (
      (data as Array<{
        id: string;
        user_id: string;
        room_id: string | null;
        cycle_number: number | null;
        type: NotificationCategory;
        title: string;
        body: string;
        read_at: string | null;
        created_at: string;
      }> | null) ?? []
    ).map((r) => ({
      id: r.id,
      userId: r.user_id,
      roomId: r.room_id,
      cycleNumber: r.cycle_number,
      category: r.type,
      title: r.title,
      body: r.body,
      read: Boolean(r.read_at),
      createdAt: r.created_at,
    }));
  }

  async markRead(userId: string, notificationId: string): Promise<void> {
    const db = this.db();
    if (!db) return;
    await db
      .from("ajo_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", notificationId)
      .eq("user_id", userId);
  }

  async markAllRead(userId: string): Promise<void> {
    const db = this.db();
    if (!db) return;
    await db
      .from("ajo_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", userId)
      .is("read_at", null);
  }
}
