"use client";

import { BOARD_SKIN_LIST, type BoardSkinId } from "@/lib/board-games/skins";

interface BoardSkinSelectorProps {
  skinId: BoardSkinId;
  onChange: (next: BoardSkinId) => void;
}

export function BoardSkinSelector({ skinId, onChange }: BoardSkinSelectorProps) {
  return (
    <div
      role="group"
      aria-label="Board skin theme"
      className="flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-0.5"
      data-testid="board-skin-selector"
    >
      {BOARD_SKIN_LIST.map((skin) => {
        const active = skin.id === skinId;
        return (
          <button
            key={skin.id}
            type="button"
            title={`${skin.name} — ${skin.description}`}
            aria-pressed={active}
            onClick={() => onChange(skin.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              active ? "bg-[#D4A359] font-semibold text-[#0C0F14]" : "text-slate-300 hover:bg-white/5 hover:text-white"
            }`}
          >
            <span className="inline-flex shrink-0 items-center -space-x-1" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full border border-black/40" style={{ backgroundColor: skin.swatchColors[1] }} />
              <span className="h-2.5 w-2.5 rounded-full border border-black/40" style={{ backgroundColor: skin.swatchColors[2] }} />
            </span>
            <span>{skin.shortName}</span>
          </button>
        );
      })}
    </div>
  );
}
