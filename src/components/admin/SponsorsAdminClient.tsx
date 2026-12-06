"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Sponsor = {
  id: string;
  company_name: string;
  slug: string;
  description: string | null;
  website: string | null;
  logo_url: string | null;
  is_active: boolean;
};

type Operator = {
  sponsor_id: string;
  user_id: string;
  role: string;
};

export function SponsorsAdminClient({
  initialSponsors,
  initialOperators,
}: {
  initialSponsors: Sponsor[];
  initialOperators: Operator[];
}) {
  const router = useRouter();
  const [sponsors, setSponsors] = useState(initialSponsors);
  const [operators, setOperators] = useState(initialOperators);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [website, setWebsite] = useState("");
  const [description, setDescription] = useState("");
  const [opSponsorId, setOpSponsorId] = useState("");
  const [opUserId, setOpUserId] = useState("");
  const [opRole, setOpRole] = useState<"owner" | "operator">("operator");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function upsert() {
    start(async () => {
      setMsg(null);
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_sponsor_upsert", {
        p_payload: {
          company_name: name.trim(),
          slug: slug.trim().toLowerCase(),
          website: website.trim() || null,
          description: description.trim() || null,
          is_active: true,
        },
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg(`Saved ${data?.company_name || name}`);
      setName("");
      setSlug("");
      setWebsite("");
      setDescription("");
      router.refresh();
      const { data: rows } = await supabase
        .from("trc_sponsors")
        .select("id, company_name, slug, description, website, logo_url, is_active")
        .order("created_at", { ascending: false });
      if (rows) setSponsors(rows as Sponsor[]);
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
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg("Operator saved");
      setOpUserId("");
      router.refresh();
      const { data: rows } = await supabase
        .from("trc_sponsor_operators")
        .select("sponsor_id, user_id, role");
      if (rows) setOperators(rows as Operator[]);
    });
  }

  function removeOperator(sponsorId: string, userId: string) {
    start(async () => {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_sponsor_remove_operator", {
        p_sponsor_id: sponsorId,
        p_user_id: userId,
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setOperators((prev) =>
        prev.filter((o) => !(o.sponsor_id === sponsorId && o.user_id === userId))
      );
    });
  }

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-5">
        <h2 className="text-lg font-semibold text-zinc-50">Create company sponsor</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <input
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            placeholder="Company name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            placeholder="slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />
          <input
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm sm:col-span-2"
            placeholder="Website"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
          <textarea
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm sm:col-span-2"
            placeholder="Description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <button
          type="button"
          disabled={pending || !name.trim() || !slug.trim()}
          onClick={upsert}
          className="mt-4 rounded-md bg-amber-500/90 px-4 py-2 text-sm font-semibold text-zinc-950 disabled:opacity-50"
        >
          Save sponsor
        </button>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-5">
        <h2 className="text-lg font-semibold text-zinc-50">Operators</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <select
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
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
          <input
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            placeholder="User UUID"
            value={opUserId}
            onChange={(e) => setOpUserId(e.target.value)}
          />
          <select
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            value={opRole}
            onChange={(e) => setOpRole(e.target.value as "owner" | "operator")}
          >
            <option value="owner">owner</option>
            <option value="operator">operator</option>
          </select>
        </div>
        <button
          type="button"
          disabled={pending || !opSponsorId || !opUserId.trim()}
          onClick={addOperator}
          className="mt-4 rounded-md border border-amber-400/40 px-4 py-2 text-sm text-amber-100 disabled:opacity-50"
        >
          Assign operator
        </button>
        <ul className="mt-4 divide-y divide-zinc-800 text-sm text-zinc-300">
          {operators.map((o) => {
            const sponsor = sponsors.find((s) => s.id === o.sponsor_id);
            return (
              <li
                key={`${o.sponsor_id}-${o.user_id}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span>
                  {sponsor?.company_name || o.sponsor_id} · {o.role} ·{" "}
                  <span className="font-mono text-xs">{o.user_id}</span>
                </span>
                <button
                  type="button"
                  className="text-rose-300 hover:underline"
                  onClick={() => removeOperator(o.sponsor_id, o.user_id)}
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-zinc-50">Active companies</h2>
        <ul className="mt-3 divide-y divide-zinc-800 border-t border-zinc-800">
          {sponsors.map((s) => (
            <li key={s.id} className="py-3 text-sm">
              <p className="font-semibold text-zinc-100">
                {s.company_name}{" "}
                <span className="font-normal text-zinc-500">/{s.slug}</span>
                {!s.is_active ? (
                  <span className="ml-2 text-rose-300">inactive</span>
                ) : null}
              </p>
              <p className="text-zinc-500">{s.description || "No description"}</p>
              <p className="font-mono text-[11px] text-zinc-600">{s.id}</p>
            </li>
          ))}
        </ul>
      </section>

      {msg ? <p className="text-sm text-amber-200">{msg}</p> : null}
    </div>
  );
}
