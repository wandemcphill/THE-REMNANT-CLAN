"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { TeamBuilder } from "@/games/trc-penalty-clash/teams/TeamBuilder";
import type {
  BallSkinId,
  CustomBallConfig,
  CustomLoadoutPreset,
  StadiumEnvironmentConfig,
  TeamRoster,
} from "@/games/trc-penalty-clash/types";
import "@/games/trc-penalty-clash/styles/penalty-clash.css";
import { pcApi } from "./api";

interface TeamResponse {
  lineup: {
    version: number;
    teamName: string;
    roster: TeamRoster;
    environment: StadiumEnvironmentConfig;
    ballSkin: BallSkinId;
    customBall: CustomBallConfig | null;
  };
  isDefault: boolean;
}

const PRESET_KEY = "trc-pc-presets-v1";

function loadPresets(): CustomLoadoutPreset[] {
  try {
    const raw = window.localStorage.getItem(PRESET_KEY);
    const parsed = raw ? (JSON.parse(raw) as CustomLoadoutPreset[]) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

/** Team builder wired to the server lineup. Saves are versioned server-side; presets are a local convenience. */
export function TeamScreen() {
  const [loaded, setLoaded] = useState<TeamResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roster, setRoster] = useState<TeamRoster | null>(null);
  const [environment, setEnvironment] = useState<StadiumEnvironmentConfig | null>(null);
  const [ballSkin, setBallSkin] = useState<BallSkinId>("classic_white");
  const [customBall, setCustomBall] = useState<CustomBallConfig | null>(null);
  const [selected, setSelected] = useState("");
  const [presets, setPresets] = useState<CustomLoadoutPreset[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    const r = await pcApi<TeamResponse>("/team");
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setLoaded(r.data);
    setRoster(r.data.lineup.roster);
    setEnvironment(r.data.lineup.environment);
    setBallSkin(r.data.lineup.ballSkin);
    setCustomBall(r.data.lineup.customBall);
    setSelected(r.data.lineup.roster.shooters[0]?.id ?? "");
    setDirty(false);
  }, []);

  useEffect(() => {
    void load();
    setPresets(loadPresets());
  }, [load]);

  const persistPresets = (next: CustomLoadoutPreset[]) => {
    setPresets(next);
    try {
      window.localStorage.setItem(PRESET_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const save = useCallback(async () => {
    if (!roster || !environment) return;
    setSaving(true);
    setMessage(null);
    const r = await pcApi<{ lineup: { version: number } }>("/team", {
      method: "PUT",
      body: { roster, environment, ballSkin, customBall },
    });
    setSaving(false);
    if (!r.ok) {
      setMessage({ tone: "error", text: r.error });
      return;
    }
    setMessage({ tone: "success", text: `Team saved (version ${r.data.lineup.version}).` });
    await load();
  }, [roster, environment, ballSkin, customBall, load]);

  const mark = useMemo(
    () => <T,>(fn: (v: T) => void) => (v: T) => {
      fn(v);
      setDirty(true);
    },
    [],
  );

  if (error) return <StatusBanner tone="error" title="Team unavailable" message={error} />;
  if (!loaded || !roster || !environment) return <LoadingSkeleton rows={6} className="rounded-2xl" />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-zinc-400">
          {loaded.isDefault ? "Default team. Save to make it yours." : `Saved version ${loaded.lineup.version}.`} Your saved team is used
          for every mode.
        </p>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !dirty}
          className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-5 text-xs disabled:opacity-50"
        >
          {saving ? "Saving..." : dirty ? "Save team" : "Saved"}
        </button>
      </div>
      {message ? <StatusBanner tone={message.tone} message={message.text} /> : null}
      <div className="pcg-penalty-clash-root" style={{ height: "auto", minHeight: 0, overflow: "visible" }}>
        <TeamBuilder
          roster={roster}
          selectedMemberId={selected}
          environment={environment}
          ballSkin={ballSkin}
          customBall={customBall}
          presets={presets}
          onSelectMember={(id) => setSelected(id)}
          onUpdateRoster={mark(setRoster)}
          onChangeEnvironment={mark(setEnvironment)}
          onChangeBallSkin={mark(setBallSkin)}
          onChangeCustomBall={mark(setCustomBall)}
          onSavePreset={(name) =>
            persistPresets([
              ...presets,
              {
                presetId: `preset-${Date.now().toString(36)}`,
                name: name.slice(0, 24),
                createdAtIso: new Date().toISOString(),
                roster,
                environment,
                ballSkin,
                customBall,
              },
            ].slice(-12))
          }
          onLoadPreset={(p) => {
            setRoster(p.roster);
            setEnvironment(p.environment);
            setBallSkin(p.ballSkin);
            setCustomBall(p.customBall);
            setDirty(true);
          }}
          onDeletePreset={(id) => persistPresets(presets.filter((p) => p.presetId !== id))}
        />
      </div>
    </div>
  );
}
