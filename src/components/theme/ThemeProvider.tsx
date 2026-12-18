"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Palette, Check, Sparkles, Moon, Crown } from "lucide-react";
import {
  resolveWorldForPath,
  type TrcAppearance,
  type TrcWorld,
} from "@/lib/layout/world-config";

export type TrcThemeId =
  | "triworld-auto"
  | "studio-dark"
  | "sovereign-obsidian";

export interface ThemeOption {
  id: TrcThemeId;
  appearance: TrcAppearance;
  name: string;
  subtitle: string;
  swatches: [string, string, string];
}

export const TRC_THEMES: ThemeOption[] = [
  {
    id: "triworld-auto",
    appearance: "auto",
    name: "Midnight Navy",
    subtitle: "Signature TRC Navy · Electric · Coral · Emerald",
    swatches: ["#060B1A", "#2E6BFF", "#FF5A36"],
  },
  {
    id: "studio-dark",
    appearance: "dark",
    name: "Studio Carbon",
    subtitle: "Matte Broadcast Carbon Across All Surfaces",
    swatches: ["#121417", "#FF4D2E", "#2CEAA3"],
  },
  {
    id: "sovereign-obsidian",
    appearance: "obsidian",
    name: "Obsidian Gold",
    subtitle: "Classic TRC Dark Luxury",
    swatches: ["#070709", "#E6B953", "#B81D3A"],
  },
];

interface ThemeContextValue {
  theme: TrcThemeId;
  setTheme: (next: TrcThemeId) => void;
  world: TrcWorld;
  appearance: TrcAppearance;
  setAppearance: (next: TrcAppearance) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "triworld-auto",
  setTheme: () => {},
  world: "clan",
  appearance: "auto",
  setAppearance: () => {},
});

export function useTrcTheme() {
  return useContext(ThemeContext);
}

export function useTrcWorld() {
  const ctx = useContext(ThemeContext);
  return {
    world: ctx.world,
    appearance: ctx.appearance,
    setAppearance: ctx.setAppearance,
  };
}

function appearanceToThemeId(appearance: TrcAppearance): TrcThemeId {
  if (appearance === "dark") return "studio-dark";
  if (appearance === "obsidian") return "sovereign-obsidian";
  return "triworld-auto";
}

function themeIdToAppearance(id: TrcThemeId): TrcAppearance {
  if (id === "studio-dark") return "dark";
  if (id === "sovereign-obsidian") return "obsidian";
  return "auto";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const world = resolveWorldForPath(pathname);
  const [appearance, setAppearanceState] = useState<TrcAppearance>("auto");

  useEffect(() => {
    document.documentElement.setAttribute("data-world", world);
  }, [world]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(
        "trc-appearance"
      ) as TrcAppearance | null;
      if (saved === "auto" || saved === "dark" || saved === "obsidian") {
        setAppearanceState(saved);
        document.documentElement.setAttribute("data-appearance", saved);
        return;
      }
      document.documentElement.setAttribute("data-appearance", "auto");
    } catch {
      document.documentElement.setAttribute("data-appearance", "auto");
    }
  }, []);

  function setAppearance(next: TrcAppearance) {
    setAppearanceState(next);
    document.documentElement.setAttribute("data-appearance", next);
    try {
      window.localStorage.setItem("trc-appearance", next);
    } catch {
      // Ignore restricted storage
    }
  }

  function setTheme(next: TrcThemeId) {
    setAppearance(themeIdToAppearance(next));
  }

  return (
    <ThemeContext.Provider
      value={{
        theme: appearanceToThemeId(appearance),
        setTheme,
        world,
        appearance,
        setAppearance,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function ThemeSwitcher({
  compact = false,
  iconOnly = false,
  placement = "bottom",
  align = "right",
}: {
  compact?: boolean;
  iconOnly?: boolean;
  placement?: "top" | "bottom";
  align?: "left" | "right";
}) {
  const { theme, setTheme } = useTrcTheme();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [menuStyle, setMenuStyle] = useState<{
    top?: number;
    bottom?: number;
    left: number;
  } | null>(null);

  const activeMeta = TRC_THEMES.find((t) => t.id === theme) || TRC_THEMES[0];

  useEffect(() => {
    if (!open) return;

    function updatePosition() {
      const btn = triggerRef.current;
      if (!btn || typeof window === "undefined") return;
      const rect = btn.getBoundingClientRect();
      const menuWidth = 288; // w-72
      const pad = 12;
      let left =
        align === "left" ? rect.left : rect.right - menuWidth;
      left = Math.max(pad, Math.min(left, window.innerWidth - menuWidth - pad));

      const estimatedHeight = 228;
      const preferTop =
        placement === "top" ||
        (rect.bottom + estimatedHeight + 12 > window.innerHeight &&
          rect.top > estimatedHeight + 12);

      if (preferTop) {
        setMenuStyle({
          bottom: Math.max(pad, window.innerHeight - rect.top + 8),
          left,
        });
      } else {
        setMenuStyle({
          top: Math.min(window.innerHeight - estimatedHeight - pad, rect.bottom + 8),
          left,
        });
      }
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, placement, align]);

  function getThemeIcon(id: TrcThemeId) {
    switch (id) {
      case "studio-dark":
        return <Moon className="h-3.5 w-3.5 text-[var(--trc-mint)]" />;
      case "sovereign-obsidian":
        return <Crown className="h-3.5 w-3.5 text-amber-400" />;
      default:
        return <Sparkles className="h-3.5 w-3.5 text-[var(--trc-flame)]" />;
    }
  }

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        title={`Switch Lighting & Appearance (${activeMeta.name})`}
        aria-label={`Switch Lighting & Appearance (${activeMeta.name})`}
        className={`inline-flex max-w-full items-center justify-center gap-1.5 rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-2)] hover:border-[var(--trc-blue)] transition cursor-pointer ${
          iconOnly
            ? "h-10 w-10 p-0 text-xs"
            : compact
              ? "px-2.5 py-1 text-[11px]"
              : "px-3.5 py-1.5 text-xs"
        } font-bold text-[var(--trc-ink)]`}
      >
        <Palette className="h-3.5 w-3.5 shrink-0 text-[var(--trc-blue)]" />
        {!iconOnly ? <span className="truncate">{activeMeta.name}</span> : null}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-50" onClick={() => setOpen(false)} />
          <div
            data-surface="dark"
            role="menu"
            style={
              menuStyle
                ? {
                    position: "fixed",
                    top: menuStyle.top,
                    bottom: menuStyle.bottom,
                    left: menuStyle.left,
                  }
                : undefined
            }
            className="fixed z-[60] w-72 rounded-2xl border border-white/15 bg-[#121417] text-[#F4F6F8] p-3 shadow-2xl"
          >
            <div className="px-2 py-1 text-[10px] font-black uppercase tracking-widest text-[#2CEAA3] flex items-center justify-between">
              <span>Appearance Mode</span>
              <span>3 Modes</span>
            </div>

            <div className="mt-1.5 space-y-1">
              {TRC_THEMES.map((opt) => {
                const selected = opt.id === theme;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setTheme(opt.id);
                      setOpen(false);
                    }}
                    className={`w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-left transition cursor-pointer ${
                      selected
                        ? "bg-white/12 border border-white/25"
                        : "hover:bg-white/5 border border-transparent"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex -space-x-1 shrink-0">
                        {opt.swatches.map((hex, idx) => (
                          <span
                            key={idx}
                            style={{ backgroundColor: hex }}
                            className="h-4 w-4 rounded-full border border-white/25"
                          />
                        ))}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold flex items-center gap-1.5 text-white">
                          {getThemeIcon(opt.id)}
                          <span className="truncate">{opt.name}</span>
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate">
                          {opt.subtitle}
                        </div>
                      </div>
                    </div>

                    {selected && (
                      <Check className="h-4 w-4 text-[#2CEAA3] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
