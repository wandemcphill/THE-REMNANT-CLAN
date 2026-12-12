"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { StatusBanner } from "@/components/ui/StatePrimitives";
import { feedbackTone } from "@/lib/ui/feedback-tone";
import {
  canonicalPositiveCoin,
  resolveLedgerAttempt,
  type LedgerAttempt,
} from "@/lib/finance/ledger-attempt";
import {
  intermediaryPermissionForChiefMod,
  validateSponsorPermissionGrant,
} from "@/lib/finance/raffle-sponsor-permissions";

type SponsorProduct = {
  name: string;
  description?: string;
  price?: string;
  image_url?: string;
  available?: boolean;
};

type Sponsor = {
  id: string;
  company_name: string;
  slug: string;
  description: string | null;
  website: string | null;
  logo_url: string | null;
  social_links: Record<string, string> | null;
  products: SponsorProduct[] | null;
  business_details: Record<string, string> | null;
  is_active: boolean;
};

type Operator = {
  sponsor_id: string;
  user_id: string;
  role: string;
  can_manage_profile?: boolean;
  can_spend_treasury?: boolean;
  username?: string | null;
  display_name?: string | null;
};

type MemberHit = {
  id: string;
  username: string;
  display_name: string | null;
  role: string;
};

type IntermediaryPermission = {
  id: string;
  actor_user_id: string;
  permission: string;
  scope: string;
  raffle_draw_id: string | null;
  revoked_at: string | null;
  created_at?: string | null;
  username?: string | null;
  display_name?: string | null;
  role?: string | null;
};

type TreasuryEvent = {
  id: string;
  sponsor_id: string;
  event_type: string;
  amount: number | string;
  actor_user_id: string | null;
  reference: string;
  created_at: string;
};

type RaffleDrawOption = {
  id: string;
  weekday?: string | null;
  status: string;
  draw_at?: string | null;
  ticket_price?: number | string | null;
};

export function SponsorsAdminClient({
  initialSponsors,
  initialOperators,
  initialIntermediaryPermissions = [],
  initialTreasuryEvents = [],
  initialRaffleDraws = [],
  isPlatformOwner = false,
}: {
  initialSponsors: Sponsor[];
  initialOperators: Operator[];
  initialIntermediaryPermissions?: IntermediaryPermission[];
  initialTreasuryEvents?: TreasuryEvent[];
  initialRaffleDraws?: RaffleDrawOption[];
  isPlatformOwner?: boolean;
}) {
  const router = useRouter();
  const [sponsors, setSponsors] = useState(initialSponsors);
  const [operators, setOperators] = useState(initialOperators);
  const [intermediaryPerms, setIntermediaryPerms] = useState(
    initialIntermediaryPermissions
  );
  const [treasuryEvents, setTreasuryEvents] = useState<TreasuryEvent[]>(
    initialTreasuryEvents
  );
  const [permSearch, setPermSearch] = useState("");
  const [permHits, setPermHits] = useState<MemberHit[]>([]);
  const [permActorId, setPermActorId] = useState("");
  const [permScope, setPermScope] = useState<"global" | "draw">("global");
  const [permDrawId, setPermDrawId] = useState("");
  const [permMsg, setPermMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [website, setWebsite] = useState("");
  const [description, setDescription] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [socialJson, setSocialJson] = useState("{}");
  const [productsJson, setProductsJson] = useState("[]");
  const [businessJson, setBusinessJson] = useState("{}");
  const [isActive, setIsActive] = useState(true);
  const [opSponsorId, setOpSponsorId] = useState("");
  const [opSearch, setOpSearch] = useState("");
  const [opHits, setOpHits] = useState<MemberHit[]>([]);
  const [opUserId, setOpUserId] = useState("");
  const [opRole, setOpRole] = useState<"owner" | "operator">("operator");
  const [opCanSpend, setOpCanSpend] = useState(false);
  const [fundSponsorId, setFundSponsorId] = useState("");
  const [fundAmount, setFundAmount] = useState("");
  const [fundNote, setFundNote] = useState("");
  const [treasuryMsg, setTreasuryMsg] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmRemoveOpKey, setConfirmRemoveOpKey] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fundAttemptRef = useRef<LedgerAttempt | null>(null);
  const fundBusyRef = useRef(false);

  async function reload() {
    const supabase = createClient();
    const [{ data: rows }, { data: ops }, { data: perms }, { data: tEvents }] = await Promise.all([
      supabase
        .from("trc_sponsors")
        .select(
          "id, company_name, slug, description, website, logo_url, social_links, products, business_details, is_active"
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("trc_sponsor_operators")
        .select("sponsor_id, user_id, role, can_manage_profile, can_spend_treasury"),
      isPlatformOwner
        ? supabase
            .from("trc_raffle_sponsor_permissions")
            .select(
              "id, actor_user_id, permission, scope, raffle_draw_id, revoked_at, created_at"
            )
            .is("revoked_at", null)
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] as IntermediaryPermission[] }),
      supabase
        .from("trc_company_treasury_events")
        .select("id, sponsor_id, event_type, amount, actor_user_id, reference, created_at")
        .order("created_at", { ascending: false })
        .limit(30),
    ]);
    if (rows) setSponsors(rows as Sponsor[]);
    if (tEvents) setTreasuryEvents(tEvents as TreasuryEvent[]);
    if (ops) {
      const ids = Array.from(new Set(ops.map((o) => o.user_id)));
      const { data: profiles } = ids.length
        ? await supabase
            .from("profiles")
            .select("id, username, display_name")
            .in("id", ids)
        : { data: [] as { id: string; username: string; display_name: string | null }[] };
      const byId = new Map((profiles || []).map((p) => [p.id, p]));
      setOperators(
        ops.map((o) => ({
          ...o,
          username: byId.get(o.user_id)?.username ?? null,
          display_name: byId.get(o.user_id)?.display_name ?? null,
        })) as Operator[]
      );
    }
    if (isPlatformOwner && perms) {
      const actorIds = Array.from(new Set(perms.map((p) => p.actor_user_id)));
      const { data: profiles } = actorIds.length
        ? await supabase
            .from("profiles")
            .select("id, username, display_name, role")
            .in("id", actorIds)
        : {
            data: [] as {
              id: string;
              username: string;
              display_name: string | null;
              role: string;
            }[],
          };
      const byId = new Map((profiles || []).map((p) => [p.id, p]));
      setIntermediaryPerms(
        perms.map((p) => ({
          ...p,
          username: byId.get(p.actor_user_id)?.username ?? null,
          display_name: byId.get(p.actor_user_id)?.display_name ?? null,
          role: byId.get(p.actor_user_id)?.role ?? null,
        })) as IntermediaryPermission[]
      );
    }
  }

  function loadSponsor(s: Sponsor) {
    setEditingId(s.id);
    setName(s.company_name);
    setSlug(s.slug);
    setWebsite(s.website || "");
    setDescription(s.description || "");
    setLogoUrl(s.logo_url || "");
    setSocialJson(JSON.stringify(s.social_links || {}, null, 2));
    setProductsJson(JSON.stringify(s.products || [], null, 2));
    setBusinessJson(JSON.stringify(s.business_details || {}, null, 2));
    setIsActive(s.is_active);
  }

  function clearForm() {
    setEditingId(null);
    setName("");
    setSlug("");
    setWebsite("");
    setDescription("");
    setLogoUrl("");
    setSocialJson("{}");
    setProductsJson("[]");
    setBusinessJson("{}");
    setIsActive(true);
  }

  function upsert() {
    start(async () => {
      setMsg(null);
      let social_links: Record<string, string> = {};
      let products: SponsorProduct[] = [];
      let business_details: Record<string, string> = {};
      try {
        social_links = JSON.parse(socialJson || "{}");
        products = JSON.parse(productsJson || "[]");
        business_details = JSON.parse(businessJson || "{}");
      } catch {
        setMsg("Invalid JSON in social links, products, or business details");
        return;
      }
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_sponsor_upsert", {
        p_payload: {
          id: editingId,
          company_name: name.trim(),
          slug: slug.trim().toLowerCase(),
          website: website.trim() || null,
          description: description.trim() || null,
          logo_url: logoUrl.trim() || null,
          social_links,
          products,
          business_details,
          is_active: isActive,
        },
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg(`Saved ${data?.company_name || name}`);
      clearForm();
      await reload();
      router.refresh();
    });
  }

  function searchMembers() {
    start(async () => {
      setMsg(null);
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_profile_search_members", {
        p_query: opSearch.trim(),
        p_limit: 20,
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setOpHits(Array.isArray(data) ? (data as MemberHit[]) : []);
    });
  }

  function addOperator() {
    start(async () => {
      setMsg(null);
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_sponsor_set_operator", {
        p_sponsor_id: opSponsorId,
        p_user_id: opUserId.trim(),
        p_role: opRole,
        p_can_manage_profile: true,
        p_can_spend_treasury: opRole === "owner" ? true : opCanSpend,
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg("Operator saved");
      setOpUserId("");
      setOpSearch("");
      setOpHits([]);
      await reload();
      router.refresh();
    });
  }

  function removeOperator(sponsorId: string, userId: string) {
    start(async () => {
      setMsg(null);
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_sponsor_remove_operator", {
        p_sponsor_id: sponsorId,
        p_user_id: userId,
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setConfirmRemoveOpKey(null);
      setMsg("Operator access revoked.");
      await reload();
      router.refresh();
    });
  }

  function searchPermissionActors() {
    start(async () => {
      setPermMsg(null);
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_profile_search_members", {
        p_query: permSearch.trim(),
        p_limit: 20,
      });
      if (error) {
        setPermMsg(error.message);
        return;
      }
      setPermHits(Array.isArray(data) ? (data as MemberHit[]) : []);
    });
  }

  function grantIntermediaryPermission() {
    start(async () => {
      setPermMsg(null);
      const permission = intermediaryPermissionForChiefMod();
      const check = validateSponsorPermissionGrant({
        actorUserId: permActorId,
        permission,
        scope: permScope,
        raffleDrawId: permScope === "draw" ? permDrawId : null,
      });
      if (!check.ok) {
        setPermMsg(check.error);
        return;
      }
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_raffle_grant_sponsor_permission", {
        p_actor_user_id: permActorId.trim(),
        p_permission: permission,
        p_scope: permScope,
        p_raffle_draw_id: permScope === "draw" ? permDrawId.trim() : null,
      });
      if (error) {
        setPermMsg(error.message);
        return;
      }
      setPermMsg("Intermediary sponsorship permission granted (audit recorded).");
      setPermActorId("");
      setPermSearch("");
      setPermHits([]);
      setPermDrawId("");
      await reload();
      router.refresh();
    });
  }

  function revokeIntermediaryPermission(permissionId: string) {
    start(async () => {
      setPermMsg(null);
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_raffle_revoke_sponsor_permission", {
        p_permission_id: permissionId,
      });
      if (error) {
        setPermMsg(error.message);
        return;
      }
      setPermMsg("Permission revoked (audit recorded).");
      await reload();
      router.refresh();
    });
  }

  function viewTreasury(sponsorId: string) {
    start(async () => {
      setTreasuryMsg(null);
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_company_treasury_balance", {
        p_sponsor_id: sponsorId,
      });
      if (error) {
        setTreasuryMsg(error.message);
        return;
      }
      setTreasuryMsg(
        `${sponsors.find((s) => s.id === sponsorId)?.company_name || sponsorId}: balance ${data?.balance ?? 0} TRC (${data?.treasury_code})`
      );
    });
  }

  function fundTreasury() {
    if (fundBusyRef.current) return;
    const amount = canonicalPositiveCoin(fundAmount);
    if (!fundSponsorId || !amount) {
      setTreasuryMsg("Choose a sponsor and enter a positive amount.");
      return;
    }
    const note = fundNote.trim();
    const random =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const attempt = resolveLedgerAttempt(
      fundAttemptRef.current,
      `treasury-fund:${fundSponsorId}:${amount}:${note}`,
      random
    );
    fundAttemptRef.current = attempt;
    fundBusyRef.current = true;
    start(async () => {
      setTreasuryMsg(null);
      try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_company_treasury_admin_fund", {
        p_payload: {
          sponsor_id: fundSponsorId,
          amount: Number(amount),
          note: note || null,
          idempotency_key: attempt.key,
        },
      });
      if (error) {
        setTreasuryMsg(`${error.message} Confirm again retries this funding.`);
        return;
      }
      fundAttemptRef.current = null;
      setTreasuryMsg(
        data?.idempotent
          ? `Already funded ${data?.amount} TRC. No second posting.`
          : `Funded ${data?.amount} TRC → ${data?.treasury_code}`
      );
      setFundAmount("");
      setFundNote("");
      await reload();
      } finally {
        fundBusyRef.current = false;
      }
    });
  }

  return (
    <div className="space-y-8">
      {msg ? <StatusBanner tone={feedbackTone(msg)} message={msg} /> : null}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 space-y-4">
        <div>
          <p className="trc-eyebrow">Directory</p>
          <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
            {editingId ? "Edit company sponsor" : "Create company sponsor"}
          </h2>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <input
            className="trc-field px-3 py-2 text-sm"
            placeholder="Company name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="trc-field px-3 py-2 text-sm"
            placeholder="slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />
          <input
            className="trc-field px-3 py-2 text-sm sm:col-span-2"
            placeholder="Website"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
          <input
            className="trc-field px-3 py-2 text-sm sm:col-span-2"
            placeholder="Logo URL"
            value={logoUrl}
            onChange={(e) => setLogoUrl(e.target.value)}
          />
          <textarea
            className="trc-field px-3 py-2 text-sm sm:col-span-2"
            placeholder="Description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <textarea
            className="trc-field px-3 py-2 text-sm font-mono sm:col-span-2"
            placeholder='Social links JSON e.g. {"tiktok":"https://..."}'
            rows={3}
            value={socialJson}
            onChange={(e) => setSocialJson(e.target.value)}
          />
          <textarea
            className="trc-field px-3 py-2 text-sm font-mono sm:col-span-2"
            placeholder='Products JSON array e.g. [{"name":"Kit","price":"50","available":true}]'
            rows={4}
            value={productsJson}
            onChange={(e) => setProductsJson(e.target.value)}
          />
          <textarea
            className="trc-field px-3 py-2 text-sm font-mono sm:col-span-2"
            placeholder='Business details JSON e.g. {"hq":"Lagos"}'
            rows={3}
            value={businessJson}
            onChange={(e) => setBusinessJson(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm text-zinc-300 sm:col-span-2">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Active (public)
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pending || !name.trim() || !slug.trim()}
            onClick={upsert}
            className="trc-gold-btn rounded-xl px-4 text-sm disabled:opacity-50"
          >
            {editingId ? "Update sponsor" : "Save sponsor"}
          </button>
          {editingId ? (
            <button
              type="button"
              onClick={clearForm}
              className="trc-btn-quiet"
            >
              Cancel edit
            </button>
          ) : null}
        </div>
      </section>

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Access</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Operators</h2>
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          Search members by username — do not rely on raw UUID entry alone.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <select
            className="trc-field px-3 py-2 text-sm"
            value={opSponsorId}
            onChange={(e) => setOpSponsorId(e.target.value)}
          >
            <option value="">Select sponsor</option>
            {sponsors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.company_name}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <input
              className="flex-1 trc-field px-3 py-2 text-sm"
              placeholder="Search username"
              value={opSearch}
              onChange={(e) => setOpSearch(e.target.value)}
            />
            <button
              type="button"
              disabled={pending || opSearch.trim().length < 2}
              onClick={searchMembers}
              className="trc-btn-quiet disabled:opacity-50"
            >
              Search
            </button>
          </div>
          {opHits.length > 0 ? (
            <ul className="sm:col-span-2 max-h-40 space-y-2 overflow-auto text-sm">
              {opHits.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    className="trc-row flex w-full items-center justify-between text-left hover:border-amber-400/40"
                    onClick={() => {
                      setOpUserId(h.id);
                      setOpSearch(h.username);
                      setOpHits([]);
                    }}
                  >
                    <span className="text-zinc-100">
                      @{h.username}
                      {h.display_name ? ` · ${h.display_name}` : ""}
                    </span>
                    <span className="text-xs text-zinc-500">{h.role}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <input
            className="trc-field px-3 py-2 text-sm sm:col-span-2"
            placeholder="Selected member id"
            value={opUserId}
            onChange={(e) => setOpUserId(e.target.value)}
          />
          <select
            className="trc-field px-3 py-2 text-sm"
            value={opRole}
            onChange={(e) => setOpRole(e.target.value as "owner" | "operator")}
          >
            <option value="owner">owner</option>
            <option value="operator">operator</option>
          </select>
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={opRole === "owner" || opCanSpend}
              disabled={opRole === "owner"}
              onChange={(e) => setOpCanSpend(e.target.checked)}
            />
            Can spend company treasury
          </label>
        </div>
        <button
          type="button"
          disabled={pending || !opSponsorId || !opUserId.trim()}
          onClick={addOperator}
          className="trc-btn-quiet disabled:opacity-50"
        >
          Assign operator
        </button>
        <ul className="space-y-2 text-sm text-[var(--trc-ink-soft)]">
          {operators.map((o) => {
            const sponsor = sponsors.find((s) => s.id === o.sponsor_id);
            const opKey = `${o.sponsor_id}-${o.user_id}`;
            return (
              <li
                key={opKey}
                className="trc-row flex flex-wrap items-center justify-between gap-2"
              >
                <span className="text-[var(--trc-ink)]">
                  {sponsor?.company_name || o.sponsor_id} ·{" "}
                  {o.username ? `@${o.username}` : o.user_id} · {o.role}
                  {o.can_spend_treasury ? " · spend" : ""}
                </span>
                {confirmRemoveOpKey === opKey ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pending}
                      className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-300 cursor-pointer disabled:opacity-50"
                      onClick={() => removeOperator(o.sponsor_id, o.user_id)}
                    >
                      Confirm revoke
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      className="trc-btn-quiet !min-h-0 !px-2 !py-1 text-xs"
                      onClick={() => setConfirmRemoveOpKey(null)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="text-xs font-semibold text-rose-400 hover:underline cursor-pointer"
                    onClick={() => setConfirmRemoveOpKey(opKey)}
                  >
                    Revoke
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {isPlatformOwner ? (
        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div>
            <p className="trc-eyebrow">Raffle intermediary</p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
              Chief moderator sponsor posting
            </h2>
            <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
              Chief moderators may post paid-raffle sponsorships only after an explicit{" "}
              <code className="text-[var(--trc-ink)]">post_for_sponsor</code> grant. Grants and revokes
              write <code className="text-[var(--trc-ink)]">trc_coin_audit_events</code>. This is separate
              from Live Stage wheel entertainment and legacy giveaways.
            </p>
          </div>
          {permMsg ? <StatusBanner tone={feedbackTone(permMsg)} message={permMsg} /> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex gap-2">
              <input
                className="flex-1 trc-field px-3 py-2 text-sm"
                placeholder="Search chief moderator username"
                value={permSearch}
                onChange={(e) => setPermSearch(e.target.value)}
              />
              <button
                type="button"
                disabled={pending || permSearch.trim().length < 2}
                onClick={searchPermissionActors}
                className="trc-btn-quiet disabled:opacity-50"
              >
                Search
              </button>
            </div>
            <select
              className="trc-field px-3 py-2 text-sm"
              value={permScope}
              onChange={(e) =>
                setPermScope(e.target.value === "draw" ? "draw" : "global")
              }
            >
              <option value="global">Global scope</option>
              <option value="draw">Single draw scope</option>
            </select>
            {permHits.length > 0 ? (
              <ul className="sm:col-span-2 max-h-40 space-y-2 overflow-auto text-sm">
                {permHits.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      className="trc-row flex w-full items-center justify-between text-left hover:border-[var(--trc-blue)]/40"
                      onClick={() => {
                        setPermActorId(h.id);
                        setPermSearch(h.username);
                        setPermHits([]);
                      }}
                    >
                      <span className="text-[var(--trc-ink)]">
                        @{h.username}
                        {h.display_name ? ` · ${h.display_name}` : ""}
                      </span>
                      <span className="text-xs text-[var(--trc-ink-muted)]">{h.role}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <input
              className="trc-field px-3 py-2 text-sm"
              placeholder="Selected actor profile id"
              value={permActorId}
              onChange={(e) => setPermActorId(e.target.value)}
            />
            {permScope === "draw" ? (
              initialRaffleDraws.length > 0 ? (
                <select
                  aria-label="Select raffle draw"
                  className="trc-field px-3 py-2 text-sm"
                  value={permDrawId}
                  onChange={(e) => setPermDrawId(e.target.value)}
                >
                  <option value="">Select raffle draw…</option>
                  {initialRaffleDraws.map((draw) => (
                    <option key={draw.id} value={draw.id}>
                      {(draw.weekday || "Raffle").toUpperCase()} · {draw.status}
                      {draw.draw_at ? ` · ${new Date(draw.draw_at).toLocaleDateString()}` : ""} ({draw.id.slice(0, 8)}…)
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="trc-field px-3 py-2 text-sm font-mono"
                  placeholder="Raffle draw UUID"
                  value={permDrawId}
                  onChange={(e) => setPermDrawId(e.target.value)}
                />
              )
            ) : null}
          </div>
          <button
            type="button"
            disabled={pending || !permActorId.trim()}
            onClick={grantIntermediaryPermission}
            className="trc-btn-quiet disabled:opacity-50"
          >
            Grant post_for_sponsor
          </button>
          <ul className="space-y-2 text-sm text-zinc-300">
            {intermediaryPerms.length === 0 ? (
              <li className="text-xs text-zinc-500">No active intermediary grants.</li>
            ) : (
              intermediaryPerms.map((p) => (
                <li
                  key={p.id}
                  className="trc-row flex flex-wrap items-center justify-between gap-2"
                >
                  <span>
                    {p.username ? `@${p.username}` : p.actor_user_id}
                    {p.role ? ` · ${p.role}` : ""} · {p.permission} · {p.scope}
                    {p.raffle_draw_id ? ` · draw ${p.raffle_draw_id.slice(0, 8)}…` : ""}
                  </span>
                  <button
                    type="button"
                    className="text-xs text-rose-300 hover:underline"
                    onClick={() => revokeIntermediaryPermission(p.id)}
                  >
                    Revoke
                  </button>
                </li>
              ))
            )}
          </ul>
        </section>
      ) : null}

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Treasury</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Company treasury</h2>
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          Company funds live in <code>company:&#123;id&#125;:trc_coin</code>. Payment
          providers stay paused — funding is owner-authorised admin transfer from
          platform treasury only.
        </p>
        {treasuryMsg ? (
          <StatusBanner tone={feedbackTone(treasuryMsg)} message={treasuryMsg} />
        ) : null}
        <div className="trc-chip-row mt-4">
          {sponsors.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={pending}
              onClick={() => viewTreasury(s.id)}
              className="trc-btn-quiet !min-h-0 !px-3 !py-1.5 text-xs"
            >
              Balance: {s.company_name}
            </button>
          ))}
        </div>
        {isPlatformOwner ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <select
              className="trc-field px-3 py-2 text-sm"
              value={fundSponsorId}
              onChange={(e) => setFundSponsorId(e.target.value)}
            >
              <option value="">Fund sponsor…</option>
              {sponsors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.company_name}
                </option>
              ))}
            </select>
            <input
              className="trc-field px-3 py-2 text-sm"
              placeholder="Amount"
              value={fundAmount}
              onChange={(e) => setFundAmount(e.target.value)}
            />
            <input
              className="trc-field px-3 py-2 text-sm"
              placeholder="Note"
              value={fundNote}
              onChange={(e) => setFundNote(e.target.value)}
            />
            <button
              type="button"
              disabled={pending || !fundSponsorId || !Number(fundAmount)}
              onClick={fundTreasury}
              className="trc-btn-quiet disabled:opacity-50 sm:col-span-3"
            >
              Admin fund from platform treasury
            </button>
          </div>
        ) : (
          <p className="mt-3 text-xs text-zinc-500">
            Only the platform owner can fund company treasuries.
          </p>
        )}

        <div className="border-t border-white/10 pt-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Recent company treasury ledger events ({treasuryEvents.length})
          </p>
          {treasuryEvents.length === 0 ? (
            <p className="text-xs text-zinc-500">No company treasury movements recorded yet.</p>
          ) : (
            <ul className="space-y-1.5 text-xs text-zinc-300">
              {treasuryEvents.map((ev) => {
                const sp = sponsors.find((s) => s.id === ev.sponsor_id);
                return (
                  <li
                    key={ev.id}
                    className="trc-row flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      <strong className="text-zinc-100">
                        {sp?.company_name || ev.sponsor_id.slice(0, 8)}
                      </strong>{" "}
                      · {ev.event_type} ·{" "}
                      <span className="font-mono text-amber-200">{ev.amount} TRC</span>
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {ev.reference} · {new Date(ev.created_at).toLocaleString()}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Roster</p>
          <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">Sponsors</h2>
        </div>
        <ul className="space-y-2 text-sm">
          {sponsors.map((s) => (
            <li
              key={s.id}
              className="trc-row flex flex-wrap items-center justify-between gap-2 text-[var(--trc-ink-soft)]"
            >
              <div>
                <p className="font-semibold text-[var(--trc-ink)]">
                  {s.company_name}{" "}
                  <span className="text-xs font-normal text-[var(--trc-ink-muted)]">/{s.slug}</span>
                </p>
                <p className="text-xs text-[var(--trc-ink-muted)]">
                  {s.is_active ? "active" : "inactive"}
                  {Array.isArray(s.products) ? ` · ${s.products.length} products` : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <a
                  href={`/sponsors/${s.slug}`}
                  className="text-xs font-semibold text-[var(--trc-blue)] hover:underline"
                >
                  Public page
                </a>
                <button
                  type="button"
                  className="text-xs font-semibold text-[var(--trc-mint)] hover:underline cursor-pointer"
                  onClick={() => loadSponsor(s)}
                >
                  Edit
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
