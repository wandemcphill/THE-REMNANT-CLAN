"use client";

import { useCallback, useEffect, useState } from "react";
import { errMsg, get, qs, rows, PILLAR_LABEL, type Pillar, type ProfileCard } from "./api";
import { useConnections } from "./ConnectionsProvider";
import { ProfileDetailModal } from "./ProfileDetailModal";
import { btnPrimary, btnQuiet, Chip, cover, Field, MediaTile, Notice, Select, VerifiedBadge } from "./ui";

interface Page { items: ProfileCard[]; page: number; total: number; hasMore: boolean }
interface SavedItem { userId: string; displayName: string; age: number; cover: ProfileCard["media"][number] | null }
type Tab = "browse" | "saved" | "likes";

export function DiscoveryView({ pillar }: { pillar: Pillar }) {
  const { me } = useConnections();
  const enabled = (me.profile?.enabledPillars as Pillar[] | undefined)?.includes(pillar);
  const [tab, setTab] = useState<Tab>("browse");
  const [f, setF] = useState({ ageMin: "", ageMax: "", radiusKm: "", sort: "recommended", verifiedOnly: false, city: "" });
  const [items, setItems] = useState<ProfileCard[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [saved, setSaved] = useState<SavedItem[]>([]);
  const [likes, setLikes] = useState<{ premium: boolean; count: number; items: SavedItem[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const search = useCallback(async (p: number, append: boolean) => {
    setLoading(true); setErr(null);
    try {
      const r = await get<Page>(`discover${qs({ pillar, page: p, ageMin: f.ageMin, ageMax: f.ageMax, radiusKm: f.radiusKm, sort: f.sort, verifiedOnly: f.verifiedOnly, city: f.city })}`);
      setItems((cur) => (append ? [...cur, ...r.items] : r.items)); setPage(r.page); setMore(r.hasMore); setTotal(r.total);
    } catch (e) { setErr(errMsg(e)); } finally { setLoading(false); }
  }, [pillar, f]);

  useEffect(() => { if (enabled && tab === "browse") void search(1, false); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [enabled, tab, pillar]);
  useEffect(() => {
    if (!enabled) return;
    if (tab === "saved") get<{ data?: SavedItem[]; items?: SavedItem[] }>(`saved${qs({ pillar })}`).then((r) => setSaved(rows(r))).catch((e) => setErr(errMsg(e)));
    if (tab === "likes") get<{ premium: boolean; count: number; items: SavedItem[] }>(`likes${qs({ pillar })}`).then(setLikes).catch((e) => setErr(errMsg(e)));
  }, [tab, pillar, enabled]);

  if (!enabled) return <Notice kind="info">{PILLAR_LABEL[pillar]} is turned off for your profile. Turn it on in <a className="underline" href="/connections/profile">My profile</a> to browse.</Notice>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5" role="tablist">
        {(["browse", "saved", "likes"] as Tab[]).map((t) => <Chip key={t} active={tab === t} tone={tab === t ? "info" : "plain"} onClick={() => setTab(t)}>{t === "browse" ? "Discover" : t === "saved" ? "Saved" : "Liked you"}</Chip>)}
      </div>
      {err ? <Notice kind="error">{err}</Notice> : null}

      {tab === "browse" ? (
        <>
          <form className="trc-card grid gap-3 rounded-2xl p-4 sm:grid-cols-3 lg:grid-cols-6" onSubmit={(e) => { e.preventDefault(); void search(1, false); }}>
            <Field label="Min age"><input type="number" min={18} max={99} className="trc-field min-h-10 w-full rounded-xl px-3" value={f.ageMin} onChange={(e) => setF({ ...f, ageMin: e.target.value })} /></Field>
            <Field label="Max age"><input type="number" min={18} max={99} className="trc-field min-h-10 w-full rounded-xl px-3" value={f.ageMax} onChange={(e) => setF({ ...f, ageMax: e.target.value })} /></Field>
            <Field label="Within"><Select value={f.radiusKm} onChange={(v) => setF({ ...f, radiusKm: v })} placeholder="Anywhere" options={["5", "10", "15", "25", "50"].map((x) => ({ value: x, label: `${x} km` }))} /></Field>
            <Field label="City"><input className="trc-field min-h-10 w-full rounded-xl px-3" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
            <Field label="Sort"><Select value={f.sort} onChange={(v) => setF({ ...f, sort: v })} options={[{ value: "recommended", label: "Recommended" }, { value: "distance", label: "Nearest" }, { value: "active", label: "Recently active" }, { value: "newest", label: "Newest" }]} /></Field>
            <div className="flex items-end gap-2">
              <label className="flex min-h-10 items-center gap-1.5 text-sm"><input type="checkbox" checked={f.verifiedOnly} onChange={(e) => setF({ ...f, verifiedOnly: e.target.checked })} /> Verified</label>
              <button type="submit" className={btnPrimary} disabled={loading}>Search</button>
            </div>
          </form>
          <p className="text-sm text-[var(--trc-ink-muted)]" aria-live="polite">{loading ? "Searching…" : `${total} ${total === 1 ? "person" : "people"} match your filters.`}</p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((c) => (
              <li key={c.userId}>
                <button type="button" onClick={() => setOpen(c.userId)} className="trc-card group block w-full overflow-hidden rounded-2xl text-left">
                  <MediaTile media={cover(c)} name={c.displayName} className="aspect-[3/4] w-full" />
                  <div className="space-y-0.5 p-3">
                    <div className="flex items-center justify-between gap-2"><span className="truncate font-semibold text-[var(--trc-ink)]">{c.displayName}, {c.age}</span>{c.compat?.scorePercent != null ? <span className="text-xs font-semibold text-[var(--trc-blue)]">{c.compat.scorePercent}%</span> : null}</div>
                    <p className="truncate text-xs text-[var(--trc-ink-muted)]">{[c.location, c.distance].filter(Boolean).join(" · ")}</p>
                    <div className="flex flex-wrap items-center gap-1">{c.verified ? <VerifiedBadge /> : null}{c.labels.map((l) => <Chip key={l} tone="warn">{l === "featured" ? "Featured" : "Boosted"}</Chip>)}</div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
          {!loading && items.length === 0 ? <Notice kind="info">No one matches right now. Try widening your filters. New members are checked against your preferences automatically.</Notice> : null}
          {more ? <button className={btnQuiet} disabled={loading} onClick={() => search(page + 1, true)}>Load more</button> : null}
        </>
      ) : null}

      {tab === "saved" ? <PeopleGrid list={saved} empty="You have not saved anyone yet." onOpen={setOpen} /> : null}
      {tab === "likes" ? (likes ? (likes.premium ? <PeopleGrid list={likes.items} empty="Nobody new has liked you yet." onOpen={setOpen} /> : <Notice kind="info">{likes.count} {likes.count === 1 ? "person has" : "people have"} liked you. See who with Connections Premium in <a className="underline" href="/connections/account">Account</a>.</Notice>) : <p role="status" className="text-sm">Loading…</p>) : null}

      {open ? <ProfileDetailModal userId={open} pillar={pillar} onClose={() => setOpen(null)} onChanged={() => { if (tab === "browse") void search(1, false); }} /> : null}
    </div>
  );
}

function PeopleGrid({ list, empty, onOpen }: { list: SavedItem[]; empty: string; onOpen: (id: string) => void }) {
  if (list.length === 0) return <Notice kind="info">{empty}</Notice>;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {list.map((s) => (
        <li key={s.userId}><button type="button" onClick={() => onOpen(s.userId)} className="trc-card block w-full overflow-hidden rounded-2xl text-left"><MediaTile media={s.cover} name={s.displayName} className="aspect-[3/4] w-full" /><p className="p-3 font-semibold">{s.displayName}, {s.age}</p></button></li>
      ))}
    </ul>
  );
}
