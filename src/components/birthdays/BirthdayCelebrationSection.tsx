"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Cake,
  Sparkles,
  Heart,
  Send,
  ArrowRight,
  PartyPopper,
  Trash2,
  Calendar,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { BirthdayWish, Profile } from "@/types/database";
import { isClanStaff, MONTH_NAMES, ROLE_META } from "@/lib/clan-config";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";

const QUICK_WISH_PRESETS = [
  "Happy glorious birthday! Wishing you long life, good health & abundant grace!",
  "Cheers to your new age! May open doors and massive blessings follow you all year!",
  "Happy Birthday from The Remnant Clan! Keep shining bright!",
];

interface BirthdayCelebrationSectionProps {
  currentUser: Profile | null;
  todaysCelebrants: Profile[];
  upcomingCelebrants: Profile[];
  initialWishes: BirthdayWish[];
  compact?: boolean;
}

export function BirthdayCelebrationSection({
  currentUser,
  todaysCelebrants,
  upcomingCelebrants,
  initialWishes,
  compact = false,
}: BirthdayCelebrationSectionProps) {
  const router = useRouter();
  const allCelebrants =
    todaysCelebrants.length > 0 ? todaysCelebrants : upcomingCelebrants;

  const [selectedCelebrantId, setSelectedCelebrantId] = useState<string>(
    allCelebrants[0]?.id || ""
  );
  const [wishText, setWishText] = useState("");
  const [wishes, setWishes] = useState<BirthdayWish[]>(initialWishes);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  // Quick Save Birthday if currentUser hasn't set theirs yet (shown on /birthdays)
  const [myDay, setMyDay] = useState(
    currentUser?.birth_day ? String(currentUser.birth_day) : ""
  );
  const [myMonth, setMyMonth] = useState(
    currentUser?.birth_month ? String(currentUser.birth_month) : ""
  );
  const [savingBirthday, setSavingBirthday] = useState(false);

  const senderCacheRef = useRef<Map<string, BirthdayWish["sender"]>>(new Map());
  const celebrantCacheRef = useRef<Map<string, BirthdayWish["celebrant"]>>(new Map());

  useEffect(() => {
    const senders = senderCacheRef.current;
    const celebrants = celebrantCacheRef.current;
    const seedProfile = (p: Profile) => {
      senders.set(p.id, {
        username: p.username,
        display_name: p.display_name,
        avatar_url: p.avatar_url,
        role: p.role,
      } as BirthdayWish["sender"]);
      celebrants.set(p.id, {
        username: p.username,
        display_name: p.display_name,
        tiktok_handle: p.tiktok_handle,
      } as BirthdayWish["celebrant"]);
    };
    if (currentUser) seedProfile(currentUser);
    for (const c of todaysCelebrants) seedProfile(c);
    for (const c of upcomingCelebrants) seedProfile(c);
    for (const w of initialWishes) {
      if (w.sender) senders.set(w.sender_id, w.sender);
      if (w.celebrant) celebrants.set(w.celebrant_id, w.celebrant);
    }
  }, [currentUser, todaysCelebrants, upcomingCelebrants, initialWishes]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("trc-birthday-wishes")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "birthday_wishes" },
        async (payload) => {
          const row = payload.new as BirthdayWish;
          let sender = senderCacheRef.current.get(row.sender_id);
          let celebrant = celebrantCacheRef.current.get(row.celebrant_id);

          const [fetchedSender, fetchedCelebrant] = await Promise.all([
            sender
              ? Promise.resolve(null)
              : supabase
                  .from("profiles")
                  .select("username, display_name, avatar_url, role")
                  .eq("id", row.sender_id)
                  .maybeSingle()
                  .then((r) => r.data),
            celebrant
              ? Promise.resolve(null)
              : supabase
                  .from("profiles")
                  .select("username, display_name, tiktok_handle")
                  .eq("id", row.celebrant_id)
                  .maybeSingle()
                  .then((r) => r.data),
          ]);

          if (fetchedSender) {
            sender = fetchedSender as BirthdayWish["sender"];
            senderCacheRef.current.set(row.sender_id, sender);
          }
          if (fetchedCelebrant) {
            celebrant = fetchedCelebrant as BirthdayWish["celebrant"];
            celebrantCacheRef.current.set(row.celebrant_id, celebrant);
          }

          setWishes((prev) => {
            if (prev.some((w) => w.id === row.id)) return prev;
            return [
              {
                ...row,
                sender: sender ?? undefined,
                celebrant: celebrant ?? undefined,
              },
              ...prev,
            ];
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function submitWish(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    if (!selectedCelebrantId || !wishText.trim()) return;

    setSending(true);
    setNotice(null);
    const supabase = createClient();
    const message = wishText.trim();

    const { data, error } = await supabase
      .from("birthday_wishes")
      .insert({
        celebrant_id: selectedCelebrantId,
        sender_id: currentUser.id,
        wish_message: message,
      })
      .select("*")
      .single();

    setSending(false);
    if (error) {
      setNotice({ tone: "error", message: error.message });
      return;
    }
    if (data) {
      const target = [...todaysCelebrants, ...upcomingCelebrants].find(
        (c) => c.id === selectedCelebrantId
      );
      setWishes((prev) => {
        if (prev.some((w) => w.id === data.id)) return prev;
        return [
          {
            ...(data as BirthdayWish),
            sender: {
              username: currentUser.username,
              display_name: currentUser.display_name,
              avatar_url: currentUser.avatar_url,
              role: currentUser.role,
            },
            celebrant: target
              ? {
                  username: target.username,
                  display_name: target.display_name,
                  tiktok_handle: target.tiktok_handle,
                }
              : undefined,
          },
          ...prev,
        ];
      });
      setWishText("");
      setNotice({
        tone: "success",
        message: "Your birthday wish was posted to the Clan Wall! (+5 Loyalty Points)",
      });
      router.refresh();
    }
  }

  async function deleteWish(id: string) {
    setNotice(null);
    const supabase = createClient();
    const { error } = await supabase.from("birthday_wishes").delete().eq("id", id);
    if (error) {
      setNotice({ tone: "error", message: error.message });
      return;
    }
    setWishes((prev) => prev.filter((w) => w.id !== id));
  }

  async function handleSaveMyBirthday(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser || !myDay || !myMonth) return;
    setSavingBirthday(true);
    setNotice(null);
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({
        birth_day: parseInt(myDay, 10),
        birth_month: parseInt(myMonth, 10),
      })
      .eq("id", currentUser.id);
    setSavingBirthday(false);
    if (error) {
      setNotice({ tone: "error", message: error.message });
      return;
    }
    setNotice({
      tone: "success",
      message: "Your birthday is now registered on the Clan Celebration Calendar.",
    });
    router.refresh();
  }

  return (
    <section
      data-surface="dark"
      className="relative overflow-hidden rounded-3xl border border-rose-400/35 bg-gradient-to-br from-[#1f0f1a] via-[#120e19] to-[#171209] p-5 sm:p-7 text-[#F4F6F8] shadow-2xl"
    >
      {/* Festive Floating Sparkles */}
      <div className="pointer-events-none absolute right-6 top-5 text-amber-300/60 animate-float-sparkle">
        <PartyPopper className="h-7 w-7" />
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Cake className="h-3.5 w-3.5" /> Clan Birthday Celebrations &amp; Wishes
          </div>
          <h2 className="mt-2 font-display text-xl font-bold text-white sm:text-2xl">
            {todaysCelebrants.length > 0
              ? `Celebrating ${todaysCelebrants.length} Clan Birthday${
                  todaysCelebrants.length > 1 ? "s" : ""
                } Today!`
              : "Upcoming Clan Birthdays & Wishes Wall"}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-300">
            Celebrate fellow Remnant Clan members and drop heartfelt birthday wishes (+5 Loyalty Points).
          </p>
        </div>

        {compact && (
          <Link
            href="/birthdays"
            className="trc-btn-quiet gap-1.5 text-xs"
          >
            <span>Open Full Birthday Hub</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {notice && (
        <StatusBanner className="mb-4" tone={notice.tone} message={notice.message} />
      )}

      {/* Optional Add My Birthday Bar on /birthdays */}
      {!compact && currentUser && (!currentUser.birth_day || !currentUser.birth_month) && (
        <form
          onSubmit={handleSaveMyBirthday}
          className="trc-row mb-6 flex flex-wrap items-center justify-between gap-3 p-4"
        >
          <div className="text-xs text-zinc-200">
            <strong className="text-amber-300">Add Your Birthday (Day &amp; Month):</strong>{" "}
            Let The Remnant Clan celebrate you on your special day!
          </div>
          <div className="flex items-center gap-2">
            <select
              required
              value={myDay}
              onChange={(e) => setMyDay(e.target.value)}
              className="trc-field"
            >
              <option value="">Day</option>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              required
              value={myMonth}
              onChange={(e) => setMyMonth(e.target.value)}
              className="trc-field"
            >
              <option value="">Month</option>
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={savingBirthday}
              className="trc-gold-btn rounded-lg px-3.5 py-1.5 text-xs cursor-pointer"
            >
              Save Birthday
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Today's & Upcoming Celebrants */}
        <div className="lg:col-span-5 space-y-4">
          {todaysCelebrants.length > 0 && (
            <div className="space-y-2.5">
              <div className="trc-eyebrow inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" /> Today&apos;s Celebrants
              </div>
              {todaysCelebrants.map((person) => {
                const isSubOnlyMember =
                  person.role === "member" && person.is_subscriber;
                const displayIdentity = isSubOnlyMember
                  ? person.tiktok_handle || `@${person.username}`
                  : person.display_name;

                return (
                  <div
                    key={person.id}
                    className={`trc-row flex items-center justify-between gap-3 transition ${
                      selectedCelebrantId === person.id
                        ? "border-amber-400 bg-amber-400/10"
                        : ""
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="relative h-14 w-14 shrink-0 rounded-2xl overflow-hidden border-2 border-amber-400 bg-zinc-900">
                        {person.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={person.avatar_url}
                            alt={displayIdentity}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center font-black text-amber-300">
                            {displayIdentity.replace("@", "").slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        {isSubOnlyMember ? (
                          <div className="text-sm font-black text-white truncate">
                            {displayIdentity}
                          </div>
                        ) : (
                          <Link
                            href={`/profile/${person.username}`}
                            className="block text-sm font-black text-white hover:text-amber-300 truncate"
                          >
                            {displayIdentity}
                          </Link>
                        )}
                        <div className="text-[11px] text-rose-200 font-semibold">
                          Celebrating Today ·{" "}
                          {person.birth_day &&
                            person.birth_month &&
                            `${person.birth_day} ${MONTH_NAMES[person.birth_month - 1]}`}
                        </div>
                        <span
                          className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                            ROLE_META[person.role].badgeClass
                          }`}
                        >
                          {person.is_subscriber && person.role === "member"
                            ? "SUBSCRIBER"
                            : ROLE_META[person.role].shortBadge}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedCelebrantId(person.id)}
                      className="trc-gold-btn shrink-0 cursor-pointer rounded-xl px-3 py-2 text-[11px]"
                    >
                      Wish
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {upcomingCelebrants.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-amber-300" /> Upcoming Clan Birthdays
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                {upcomingCelebrants.slice(0, compact ? 3 : 8).map((u) => {
                  const label =
                    u.role === "member" && u.is_subscriber
                      ? u.tiktok_handle || `@${u.username}`
                      : u.display_name;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setSelectedCelebrantId(u.id)}
                      className={`trc-row w-full flex items-center justify-between text-xs text-left cursor-pointer transition ${
                        selectedCelebrantId === u.id ? "border-amber-400 bg-amber-400/10" : "hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-8 w-8 rounded-full overflow-hidden border border-amber-400/40 bg-zinc-900 shrink-0">
                          {u.avatar_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={u.avatar_url}
                              alt={label}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <span className="font-bold text-white truncate">{label}</span>
                      </div>
                      <span className="text-[11px] font-bold text-amber-300 shrink-0">
                        {u.birth_day}{" "}
                        {u.birth_month ? MONTH_NAMES[u.birth_month - 1]?.slice(0, 3) : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Send Birthday Wish Form + Live Wishes Wall */}
        <div className="trc-card space-y-4 rounded-3xl p-5 sm:p-6 lg:col-span-7">
          <form onSubmit={submitWish} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-white flex items-center gap-1.5">
                <Heart className="h-3.5 w-3.5 text-rose-400 fill-rose-400" />
                Send a Birthday Wish to:
              </label>

              <select
                value={selectedCelebrantId}
                onChange={(e) => setSelectedCelebrantId(e.target.value)}
                className="trc-field font-bold text-amber-200"
              >
                {[...todaysCelebrants, ...upcomingCelebrants].map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.role === "member" && c.is_subscriber
                      ? c.tiktok_handle || `@${c.username}`
                      : c.display_name}{" "}
                    ({c.birth_day}{" "}
                    {c.birth_month ? MONTH_NAMES[c.birth_month - 1]?.slice(0, 3) : ""})
                  </option>
                ))}
              </select>
            </div>

            {/* 1-Tap Quick Festive Presets */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_WISH_PRESETS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setWishText(preset)}
                  className="trc-btn-quiet max-w-full cursor-pointer truncate rounded-full px-2.5 text-[10px] text-zinc-300"
                >
                  {preset.slice(0, 44)}...
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                maxLength={500}
                value={wishText}
                onChange={(e) => setWishText(e.target.value)}
                placeholder={
                  currentUser
                    ? "Write your heartfelt birthday blessing & prayer..."
                    : "Sign in with username to send a birthday wish..."
                }
                className="trc-field flex-1"
              />
              <button
                type="submit"
                disabled={sending || !selectedCelebrantId}
                className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs shrink-0 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send Wish</span>
              </button>
            </div>
          </form>

          {/* Live Birthday Wishes Feed */}
          <div className="pt-3 border-t border-white/10 space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {wishes.length === 0 ? (
              <EmptyState
                title="No wishes yet"
                description="Be the first to send a birthday wish to a clan celebrant."
              />
            ) : null}
            {wishes.slice(0, compact ? 5 : 25).map((w) => {
              const canRemove =
                currentUser &&
                (currentUser.id === w.sender_id ||
                  currentUser.id === w.celebrant_id ||
                  isClanStaff(currentUser.role));

              return (
                <div
                  key={w.id}
                  className="trc-row text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-extrabold text-amber-200">
                        @{w.sender?.username || "member"}
                      </span>
                      <span className="text-zinc-500">→</span>
                      <span className="font-bold text-rose-300">
                        {w.celebrant?.tiktok_handle ||
                          w.celebrant?.display_name ||
                          "Celebrant"}
                      </span>
                    </div>
                    {canRemove && (
                      <button
                        type="button"
                        onClick={() => deleteWish(w.id)}
                        className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                        title="Remove wish"
                        aria-label="Remove birthday wish"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-zinc-200 leading-relaxed">
                    {w.wish_message}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
