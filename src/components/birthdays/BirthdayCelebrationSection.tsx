"use client";

import { useEffect, useState } from "react";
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

const QUICK_WISH_PRESETS = [
  "🎂 Happy glorious birthday! Wishing you long life, good health & abundant grace!",
  "👑 Cheers to your new age! May open doors and massive blessings follow you all year!",
  "🥂 Happy Birthday from The Remnant Clan! Keep shining bright!",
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
  const [sentBanner, setSentBanner] = useState<string | null>(null);

  // Quick Save Birthday if currentUser hasn't set theirs yet (shown on /birthdays)
  const [myDay, setMyDay] = useState(
    currentUser?.birth_day ? String(currentUser.birth_day) : ""
  );
  const [myMonth, setMyMonth] = useState(
    currentUser?.birth_month ? String(currentUser.birth_month) : ""
  );
  const [savingBirthday, setSavingBirthday] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("trc-birthday-wishes")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "birthday_wishes" },
        async (payload) => {
          const row = payload.new as BirthdayWish;
          const [{ data: sender }, { data: celebrant }] = await Promise.all([
            supabase
              .from("profiles")
              .select("username, display_name, avatar_url, role")
              .eq("id", row.sender_id)
              .maybeSingle(),
            supabase
              .from("profiles")
              .select("username, display_name, tiktok_handle")
              .eq("id", row.celebrant_id)
              .maybeSingle(),
          ]);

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
    setSentBanner(null);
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
    if (!error && data) {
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
      setSentBanner(
        `🎉 Your birthday wish was posted to the Clan Wall! (+5 Loyalty Points)`
      );
      router.refresh();
    }
  }

  async function deleteWish(id: string) {
    const supabase = createClient();
    const { error } = await supabase.from("birthday_wishes").delete().eq("id", id);
    if (!error) {
      setWishes((prev) => prev.filter((w) => w.id !== id));
    }
  }

  async function handleSaveMyBirthday(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser || !myDay || !myMonth) return;
    setSavingBirthday(true);
    const supabase = createClient();
    await supabase
      .from("profiles")
      .update({
        birth_day: parseInt(myDay, 10),
        birth_month: parseInt(myMonth, 10),
      })
      .eq("id", currentUser.id);
    setSavingBirthday(false);
    setSentBanner("🎂 Your birthday is now registered on the Clan Celebration Calendar!");
    router.refresh();
  }

  return (
    <section className="relative overflow-hidden rounded-3xl border border-rose-400/35 bg-gradient-to-br from-[#1f0f1a] via-[#120e19] to-[#171209] p-5 sm:p-7 shadow-2xl">
      {/* Festive Floating Sparkles */}
      <div className="pointer-events-none absolute right-6 top-5 text-amber-300/60 animate-float-sparkle">
        <PartyPopper className="h-7 w-7" />
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/45 bg-rose-500/20 px-3 py-1 text-[10px] font-black uppercase tracking-[0.2em] text-rose-200">
            <Cake className="h-3.5 w-3.5 text-amber-300" /> Clan Birthday Celebrations &amp; Wishes
          </div>
          <h2 className="mt-2 text-xl sm:text-2xl font-black text-white">
            {todaysCelebrants.length > 0
              ? `🎂 Celebrating ${todaysCelebrants.length} Clan Birthday${
                  todaysCelebrants.length > 1 ? "s" : ""
                } Today!`
              : "🎂 Upcoming Clan Birthdays & Wishes Wall"}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-300">
            Celebrate fellow Remnant Clan members and drop heartfelt birthday wishes (+5 Loyalty Points).
          </p>
        </div>

        {compact && (
          <Link
            href="/birthdays"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 py-2 text-xs font-extrabold text-amber-200 hover:bg-amber-400 hover:text-black transition"
          >
            <span>Open Full Birthday Hub</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {sentBanner && (
        <div className="mb-4 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-200">
          {sentBanner}
        </div>
      )}

      {/* Optional Add My Birthday Bar on /birthdays */}
      {!compact && currentUser && (!currentUser.birth_day || !currentUser.birth_month) && (
        <form
          onSubmit={handleSaveMyBirthday}
          className="mb-6 rounded-2xl border border-amber-400/35 bg-black/45 p-4 flex flex-wrap items-center justify-between gap-3"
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
              className="rounded-lg border border-white/15 bg-zinc-950 px-3 py-1.5 text-xs text-white"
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
              className="rounded-lg border border-white/15 bg-zinc-950 px-3 py-1.5 text-xs text-white"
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
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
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
                    className={`rounded-2xl border-2 p-4 flex items-center justify-between gap-3 transition ${
                      selectedCelebrantId === person.id
                        ? "border-amber-400 bg-amber-400/10"
                        : "border-white/10 bg-black/45"
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="relative h-14 w-14 shrink-0 rounded-2xl overflow-hidden border-2 border-amber-400 bg-zinc-900">
                        {person.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={person.avatar_url}
                            alt={displayIdentity}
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
                          🎂 Celebrating Today ·{" "}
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
                      className="shrink-0 rounded-xl bg-amber-400 px-3 py-2 text-[11px] font-black text-black hover:bg-amber-300 cursor-pointer"
                    >
                      Wish 🎂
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
                    <div
                      key={u.id}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-8 w-8 rounded-full overflow-hidden border border-amber-400/40 bg-zinc-900 shrink-0">
                          {u.avatar_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={u.avatar_url}
                              alt={label}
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
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Send Birthday Wish Form + Live Wishes Wall */}
        <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-black/45 p-4 sm:p-5 space-y-4">
          <form onSubmit={submitWish} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-white flex items-center gap-1.5">
                <Heart className="h-3.5 w-3.5 text-rose-400 fill-rose-400" />
                Send a Birthday Wish to:
              </label>

              <select
                value={selectedCelebrantId}
                onChange={(e) => setSelectedCelebrantId(e.target.value)}
                className="rounded-xl border border-amber-400/35 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-amber-200"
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
                  className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] text-zinc-300 hover:border-amber-400/40 hover:text-amber-200 transition cursor-pointer truncate max-w-full"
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
                className="flex-1 rounded-xl border border-white/15 bg-black/65 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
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
            {wishes.slice(0, compact ? 5 : 25).map((w) => {
              const canRemove =
                currentUser &&
                (currentUser.id === w.sender_id ||
                  currentUser.id === w.celebrant_id ||
                  isClanStaff(currentUser.role));

              return (
                <div
                  key={w.id}
                  className="rounded-xl border border-white/5 bg-white/[0.03] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-extrabold text-amber-200">
                        @{w.sender?.username || "member"}
                      </span>
                      <span className="text-zinc-500">→</span>
                      <span className="font-bold text-rose-300">
                        🎂{" "}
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
