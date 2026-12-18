"use client";

import { useCallback, useEffect, useState } from "react";
import { errMsg, get, post, qs, rows, PILLAR_LABEL, type Pillar, type ProfileCard } from "./api";
import { useConnections } from "./ConnectionsProvider";
import { ProfileDetailModal } from "./ProfileDetailModal";
import { btnPrimary, btnQuiet, Chip, cover, Field, MediaTile, MultiPick, Notice, Select, VerifiedBadge } from "./ui";

interface Page { items: ProfileCard[]; page: number; total: number; hasMore: boolean }
interface SavedItem { userId: string; displayName: string; age: number; cover: ProfileCard["media"][number] | null }
type Tab = "browse" | "saved" | "likes";
interface SearchQuestion { id: string; category: string; type: string; prompt: string; options: string[]; min: number | null; max: number | null }
interface AnswerDraft { questionId: string; values: string[]; text: string; min: string; max: string }
const blankAnswer = (questionId = ""): AnswerDraft => ({ questionId, values: [], text: "", min: "", max: "" });

type AnswerFilter =
  | { questionId: string; contains: string }
  | { questionId: string; values: string[] }
  | { questionId: string; min?: number; max?: number };

function answerPayload(drafts: AnswerDraft[], questions: SearchQuestion[]): AnswerFilter[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  return drafts.flatMap((d): AnswerFilter[] => {
    const q = byId.get(d.questionId);
    if (!q) return [];
    if (q.type === "short_text" || q.type === "long_text") return d.text.trim().length >= 2 ? [{ questionId: q.id, contains: d.text.trim() }] : [];
    if (q.type === "numeric" || q.type === "rating_scale") {
      const min = d.min.trim() === "" ? undefined : Number(d.min);
      const max = d.max.trim() === "" ? undefined : Number(d.max);
      return min == null && max == null ? [] : [{ questionId: q.id, min, max }];
    }
    return d.values.length ? [{ questionId: q.id, values: d.values }] : [];
  });
}

export function DiscoveryView({ pillar }: { pillar: Pillar }) {
  const { me } = useConnections();
  const enabled = (me.profile?.enabledPillars as Pillar[] | undefined)?.includes(pillar);
  const [tab, setTab] = useState<Tab>("browse");
  const [f, setF] = useState({ ageMin: "", ageMax: "", radiusKm: "", sort: "recommended", verifiedOnly: false, city: "" });
  const [questions, setQuestions] = useState<SearchQuestion[]>([]);
  const [answerDrafts, setAnswerDrafts] = useState<AnswerDraft[]>([]);
  const [items, setItems] = useState<ProfileCard[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [saved, setSaved] = useState<SavedItem[]>([]);
  const [likes, setLikes] = useState<{ premium: boolean; count: number; items: SavedItem[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [savedSearches, setSavedSearches] = useState<Array<{ id: string; name: string }>>([]);
  const [saveName, setSaveName] = useState("");
  const [saving, setSaving] = useState(false);
  const [activeSearch, setActiveSearch] = useState<string | null>(null);

  const search = useCallback(async (p: number, append: boolean) => {
    setLoading(true); setErr(null);
    try {
      const num = (v: string) => (v.trim() ? Number(v) : undefined);
      const answers = answerPayload(answerDrafts, questions);
      const r = await post<Page>("discover", {
        pillar, page: p, ageMin: num(f.ageMin), ageMax: num(f.ageMax), radiusKm: num(f.radiusKm), sort: f.sort,
        verifiedOnly: f.verifiedOnly || undefined, city: f.city.trim() || undefined, answers: answers.length ? answers : undefined,
      });
      setItems((cur) => (append ? [...cur, ...r.items] : r.items)); setPage(r.page); setMore(r.hasMore); setTotal(r.total);
    } catch (e) { setErr(errMsg(e)); } finally { setLoading(false); }
  }, [pillar, f, answerDrafts, questions]);

  useEffect(() => {
    if (!enabled || tab !== "browse") return;
    const id = new URLSearchParams(window.location.search).get("search");
    if (id) void runSaved(id);
    else void search(1, false);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [enabled, tab, pillar]);
  useEffect(() => {
    if (!enabled) return;
    get<{ data?: SearchQuestion[]; items?: SearchQuestion[] }>(`questions${qs({ pillar })}`).then((r) => setQuestions(rows(r))).catch(() => undefined);
    get<{ items?: Array<{ id: string; name: string; pillar: string }> }>("searches")
      .then((r) => setSavedSearches(rows(r).filter((s) => s.pillar === pillar).map((s) => ({ id: s.id, name: s.name }))))
      .catch(() => undefined);
  }, [enabled, pillar]);

  async function runSaved(id: string, pageNum = 1, append = false) {
    setLoading(true); setErr(null); setActiveSearch(id);
    try {
      const r = await get<Page>(`searches/${id}/run${qs({ page: pageNum })}`);
      setItems((cur) => (append ? [...cur, ...r.items] : r.items)); setPage(r.page); setMore(r.hasMore); setTotal(r.total);
    } catch (e) { setErr(errMsg(e)); } finally { setLoading(false); }
  }

  function clearSavedParam() {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("search")) return;
    url.searchParams.delete("search");
    window.history.replaceState(null, "", url);
  }

  async function saveCurrent() {
    const name = saveName.trim();
    if (!name) return;
    setSaving(true); setErr(null);
    const num = (v: string) => (v.trim() ? Number(v) : undefined);
    try {
      await post("searches", {
        name, pillar,
        filters: { ageMin: num(f.ageMin), ageMax: num(f.ageMax), radiusKm: num(f.radiusKm), city: f.city.trim() || undefined, sort: f.sort, verifiedOnly: f.verifiedOnly || undefined, answers: answerPayload(answerDrafts, questions) },
      });
      setSaveName("");
      const r = await get<{ items?: Array<{ id: string; name: string; pillar: string }> }>("searches");
      setSavedSearches(rows(r).filter((s) => s.pillar === pillar).map((s) => ({ id: s.id, name: s.name })));
    } catch (e) { setErr(errMsg(e)); } finally { setSaving(false); }
  }

  const activeFilters = [f.ageMin, f.ageMax, f.radiusKm, f.city, f.verifiedOnly ? "v" : "", f.sort !== "recommended" ? f.sort : ""].filter(Boolean).length + answerPayload(answerDrafts, questions).length;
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
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnQuiet} aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)}>
              {filtersOpen ? "Hide filters" : "Filters"}{activeFilters ? ` · ${activeFilters}` : ""}
            </button>
            {activeSearch ? <Chip tone="info">Saved search</Chip> : null}
          </div>
          {savedSearches.length > 0 ? (
            <div className="flex gap-1.5 overflow-x-auto" aria-label="Saved searches">
              {savedSearches.map((s) => <Chip key={s.id} active={activeSearch === s.id} tone={activeSearch === s.id ? "info" : "plain"} onClick={() => void runSaved(s.id)}>{s.name}</Chip>)}
            </div>
          ) : null}
          {filtersOpen ? (
          <form className="trc-card grid gap-3 rounded-2xl p-4 sm:grid-cols-3 lg:grid-cols-6" onSubmit={(e) => { e.preventDefault(); clearSavedParam(); setActiveSearch(null); void search(1, false); }}>
            <Field label="Min age"><input type="number" min={18} max={99} className="trc-field min-h-10 w-full rounded-xl px-3" value={f.ageMin} onChange={(e) => setF({ ...f, ageMin: e.target.value })} /></Field>
            <Field label="Max age"><input type="number" min={18} max={99} className="trc-field min-h-10 w-full rounded-xl px-3" value={f.ageMax} onChange={(e) => setF({ ...f, ageMax: e.target.value })} /></Field>
            <Field label="Within"><Select value={f.radiusKm} onChange={(v) => setF({ ...f, radiusKm: v })} placeholder="Anywhere" options={["5", "10", "15", "25", "50"].map((x) => ({ value: x, label: `${x} km` }))} /></Field>
            <Field label="City"><input className="trc-field min-h-10 w-full rounded-xl px-3" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
            <Field label="Sort"><Select value={f.sort} onChange={(v) => setF({ ...f, sort: v })} options={[{ value: "recommended", label: "Recommended" }, { value: "distance", label: "Nearest" }, { value: "active", label: "Recently active" }, { value: "newest", label: "Newest" }]} /></Field>
            <div className="flex items-end gap-2">
              <label className="flex min-h-10 items-center gap-1.5 text-sm"><input type="checkbox" checked={f.verifiedOnly} onChange={(e) => setF({ ...f, verifiedOnly: e.target.checked })} /> Verified</label>
              <button type="submit" className={btnPrimary} disabled={loading}>Search</button>
            </div>
            <AnswerSearch questions={questions} drafts={answerDrafts} onChange={setAnswerDrafts} />
            <div className="flex flex-wrap items-end gap-2 sm:col-span-3 lg:col-span-6">
              <Field label="Save these filters" hint="Needs Advanced Search or Premium. Up to 10.">
                <input className="trc-field min-h-10 w-full rounded-xl px-3 sm:w-64" maxLength={40} value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder="Name this search" />
              </Field>
              <button type="button" className={btnQuiet} disabled={saving || !saveName.trim()} onClick={() => void saveCurrent()}>{saving ? "Saving…" : "Save search"}</button>
            </div>
          </form>
          ) : null}
          <p className="text-sm text-[var(--trc-ink-muted)]" aria-live="polite">{loading ? "Searching…" : `${total} ${total === 1 ? "person" : "people"} match your filters.`}</p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((c) => (
              <li key={c.userId}>
                <button type="button" onClick={() => setOpen(c.userId)} className="trc-card group block w-full overflow-hidden rounded-2xl text-left">
                  <MediaTile media={cover(c)} name={c.displayName} className="aspect-[3/4] w-full" />
                  <div className="space-y-0.5 p-3">
                    <div className="flex items-center justify-between gap-2"><span className="truncate font-semibold text-[var(--trc-ink)]">{c.displayName}, {c.age}</span>{c.compat?.scorePercent != null ? <span className="text-xs font-semibold text-[var(--trc-blue)]">{c.compat.scorePercent}%</span> : null}</div>
                    <p className="truncate text-xs text-[var(--trc-ink-muted)]">{[c.location, c.distance].filter(Boolean).join(" · ")}</p>
                    <div className="flex flex-wrap items-center gap-1">{c.verified ? <VerifiedBadge /> : null}{c.ajoTrust?.greenAjoStars ? <Chip tone="ok">★ {c.ajoTrust.greenAjoStars} Ajo</Chip> : null}{c.ajoTrust?.activeRedDefaults ? <Chip tone="warn">Ajo Red Marker</Chip> : null}{c.labels.map((l) => <Chip key={l} tone="warn">{l === "featured" ? "Featured" : "Boosted"}</Chip>)}</div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
          {!loading && items.length === 0 ? <Notice kind="info">No one matches right now. Try widening your filters. New members are checked against your preferences automatically.</Notice> : null}
          {more ? <button className={btnQuiet} disabled={loading} onClick={() => (activeSearch ? void runSaved(activeSearch, page + 1, true) : void search(page + 1, true))}>Load more</button> : null}
        </>
      ) : null}

      {tab === "saved" ? <PeopleGrid list={saved} empty="You have not saved anyone yet." onOpen={setOpen} /> : null}
      {tab === "likes" ? (likes ? (likes.premium ? <PeopleGrid list={likes.items} empty="Nobody new has liked you yet." onOpen={setOpen} /> : <Notice kind="info">{likes.count} {likes.count === 1 ? "person has" : "people have"} liked you. See who with Connections Premium in <a className="underline" href="/connections/account">Account</a>.</Notice>) : <p role="status" className="text-sm">Loading…</p>) : null}

      {open ? <ProfileDetailModal userId={open} pillar={pillar} onClose={() => setOpen(null)} onChanged={() => { if (tab === "browse") void search(1, false); }} /> : null}
    </div>
  );
}

const ANSWER_FIRST = ["Watching and listening", "Dating", "Career", "Background", "Communication", "Children and family", "Personality", "Interests"];

function AnswerSearch({ questions, drafts, onChange }: { questions: SearchQuestion[]; drafts: AnswerDraft[]; onChange: (next: AnswerDraft[]) => void }) {
  const categories = [...new Set(questions.map((q) => q.category))].sort((a, b) => {
    const rank = (c: string) => { const i = ANSWER_FIRST.indexOf(c); return i === -1 ? 99 : i; };
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  const patch = (i: number, next: AnswerDraft) => onChange(drafts.map((d, n) => (n === i ? next : d)));
  return (
    <fieldset className="space-y-3 sm:col-span-3 lg:col-span-6">
      <legend className="text-sm font-semibold text-[var(--trc-ink)]">Search by answers</legend>
      <p className="text-xs text-[var(--trc-ink-muted)]">Use this for a first date, family, where someone hails from, work, love language, interests such as dancing, raves, the gym, track and field, the arcade, the beach or video games, the kinds of video games they play, or the series, films, music and genres they enjoy. A blank answer is never a match. You can combine up to 8.</p>
      {drafts.map((d, i) => {
        const q = questions.find((item) => item.id === d.questionId);
        return (
          <div key={`${i}-${d.questionId}`} className="space-y-2 rounded-xl border border-[var(--trc-border)] p-3">
            <div className="flex flex-wrap gap-2">
              <select className="trc-field min-h-10 min-w-0 flex-1 rounded-xl px-3" aria-label={`Question ${i + 1}`} value={d.questionId} onChange={(e) => patch(i, blankAnswer(e.target.value))}>
                <option value="">Choose a question</option>
                {categories.map((cat) => (
                  <optgroup key={cat} label={cat}>
                    {questions.filter((item) => item.category === cat).map((item) => <option key={item.id} value={item.id}>{item.prompt}</option>)}
                  </optgroup>
                ))}
              </select>
              <button type="button" className={btnQuiet} onClick={() => onChange(drafts.filter((_, n) => n !== i))}>Remove</button>
            </div>
            {q && (q.type === "short_text" || q.type === "long_text") ? (
              <input className="trc-field min-h-10 w-full rounded-xl px-3" value={d.text} maxLength={80} placeholder="e.g. Enugu, The Office, Asake" onChange={(e) => patch(i, { ...d, text: e.target.value })} />
            ) : null}
            {q && (q.type === "numeric" || q.type === "rating_scale") ? (
              <div className="flex gap-2">
                <Field label="At least"><input type="number" min={q.min ?? undefined} max={q.max ?? undefined} className="trc-field min-h-10 w-24 rounded-xl px-3" value={d.min} onChange={(e) => patch(i, { ...d, min: e.target.value })} /></Field>
                <Field label="At most"><input type="number" min={q.min ?? undefined} max={q.max ?? undefined} className="trc-field min-h-10 w-24 rounded-xl px-3" value={d.max} onChange={(e) => patch(i, { ...d, max: e.target.value })} /></Field>
              </div>
            ) : null}
            {q && q.type === "yes_no" ? <MultiPick options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]} value={d.values} onChange={(values) => patch(i, { ...d, values: values.slice(-1) })} /> : null}
            {q && ["single_choice", "multiple_choice", "a_or_b"].includes(q.type) ? <MultiPick options={q.options.map((o) => ({ value: o, label: o }))} value={d.values} onChange={(values) => patch(i, { ...d, values })} /> : null}
          </div>
        );
      })}
      {drafts.length < 8 ? <button type="button" className={btnQuiet} onClick={() => onChange([...drafts, blankAnswer()])}>Add an answer filter</button> : null}
    </fieldset>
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
