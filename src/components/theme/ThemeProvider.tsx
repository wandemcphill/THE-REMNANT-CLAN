"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { Palette, Check, Sun, Moon, Gem, Sparkles, Compass } from "lucide-react";

export type TrcThemeId =
  | "sovereign-obsidian"
  | "ivory-daylight"
  | "royal-emerald"
  | "imperial-amethyst"
  | "sapphire-executive";

export interface ThemeOption {
  id: TrcThemeId;
  name: string;
  subtitle: string;
  swatches: [string, string, string];
  isLight?: boolean;
}

export const TRC_THEMES: ThemeOption[] = [
  {
    id: "sovereign-obsidian",
    name: "Obsidian Gold",
    subtitle: "Signature Dark Luxury",
    swatches: ["#070709", "#E6B953", "#B81D3A"],
  },
  {
    id: "ivory-daylight",
    name: "Ivory Daylight",
    subtitle: "Crisp Light & Burnished Gold",
    swatches: ["#FAF7F0", "#FFFFFF", "#B88014"],
    isLight: true,
  },
  {
    id: "royal-emerald",
    name: "Royal Emerald",
    subtitle: "Heritage Green & Gold",
    swatches: ["#041711", "#0B291F", "#E6B953"],
  },
  {
    id: "imperial-amethyst",
    name: "Imperial Amethyst",
    subtitle: "Velvet Plum & Rose Gold",
    swatches: ["#120822", "#20103A", "#F4B950"],
  },
  {
    id: "sapphire-executive",
    name: "Sapphire Executive",
    subtitle: "Midnight Navy & Platinum",
    swatches: ["#060E1C", "#0F1E36", "#60A5FA"],
  },
];

interface ThemeContextValue {
  theme: TrcThemeId;
  setTheme: (next: TrcThemeId) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "sovereign-obsidian",
  setTheme: () => {},
});

export function useTrcTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<TrcThemeId>("sovereign-obsidian");

  useEffect(() => {
    const saved = window.localStorage.getItem("trc-theme") as TrcThemeId | null;
    if (saved && TRC_THEMES.some((t) => t.id === saved)) {
      setThemeState(saved);
      document.documentElement.setAttribute("data-theme", saved);
    } else {
      document.documentElement.setAttribute("data-theme", "sovereign-obsidian");
    }
  }, []);

  function setTheme(next: TrcThemeId) {
    setThemeState(next);
    document.documentElement.setAttribute("data-theme", next);
    window.localStorage.setItem("trc-theme", next);
  }

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function ThemeSwitcher({
  compact = false,
  placement = "bottom",
  align = "right",
}: {
  compact?: boolean;
  placement?: "top" | "bottom";
  align?: "left" | "right";
}) {
  const { theme, setTheme } = useTrcTheme();
  const [open, setOpen] = useState(false);

  const activeMeta =
    TRC_THEMES.find((t) => t.id === theme) || TRC_THEMES[0];

  function getThemeIcon(id: TrcThemeId) {
    switch (id) {
      case "ivory-daylight":
        return <Sun className="h-3.5 w-3.5 text-amber-500" />;
      case "royal-emerald":
        return <Gem className="h-3.5 w-3.5 text-emerald-400" />;
      case "imperial-amethyst":
        return <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />;
      case "sapphire-executive":
        return <Compass className="h-3.5 w-3.5 text-sky-400" />;
      default:
        return <Moon className="h-3.5 w-3.5 text-amber-300" />;
    }
  }

  const popoverPosition = `${
    placement === "top" ? "bottom-full mb-2" : "mt-2"
  } ${align === "left" ? "left-0" : "right-0"}`;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        title="Switch Platform Theme"
        className={`inline-flex max-w-full items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/10 hover:bg-amber-400/20 transition cursor-pointer ${
          compact ? "px-2.5 py-1 text-[11px]" : "px-3.5 py-1.5 text-xs"
        } font-bold text-amber-200 theme-switcher-pill`}
      >
        <Palette className="h-3.5 w-3.5 text-amber-400" />
        <span>{activeMeta.name}</span>
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div
            className={`absolute ${popoverPosition} z-50 w-72 rounded-2xl border border-amber-400/35 bg-[#0e0e16] text-zinc-100 p-3 shadow-[0_24px_60px_rgba(0,0,0,0.85)] theme-popover-panel`}
          >
            <div className="px-2 py-1 text-[10px] font-black uppercase tracking-widest text-amber-400 flex items-center justify-between">
              <span>Choose Platform Theme</span>
              <span>5 Styles</span>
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
                        ? "bg-amber-400/20 border border-amber-400/50"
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
                        <div className="text-xs font-extrabold flex items-center gap-1.5">
                          {getThemeIcon(opt.id)}
                          <span className="truncate">{opt.name}</span>
                        </div>
                        <div className="text-[10px] opacity-70 truncate">
                          {opt.subtitle}
                        </div>
                      </div>
                    </div>

                    {selected && (
                      <Check className="h-4 w-4 text-amber-400 shrink-0" />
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
