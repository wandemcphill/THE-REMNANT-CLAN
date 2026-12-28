"use client";

import { useState } from "react";
import type { PlacedTile, ScrabbleBoardCell } from "@/lib/games/scrabble/types";
import { getEffectiveLetter } from "@/lib/games/scrabble/engine";
import { type BoardSkinId, DEFAULT_BOARD_SKIN, getBoardSkin } from "@/lib/board-games/skins";

interface ScrabbleBoardProps {
  board: ScrabbleBoardCell[][];
  draftPlacements: PlacedTile[];
  lastTurnPlacements: Array<{ row: number; col: number }>;
  hintPlacements?: Array<{ row: number; col: number; letter: string }>;
  fullScreen?: boolean;
  skinId?: BoardSkinId;
  canInteract: boolean;
  hasSelectedRackTile: boolean;
  onCellClick: (row: number, col: number) => void;
  onDropRackTile?: (row: number, col: number, tileId: string) => void;
  onMoveDraftTile?: (fromRow: number, fromCol: number, toRow: number, toCol: number) => void;
}

const COL_LABELS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O"];

export function ScrabbleBoard({
  board,
  draftPlacements,
  lastTurnPlacements,
  hintPlacements = [],
  fullScreen = false,
  skinId = DEFAULT_BOARD_SKIN,
  canInteract,
  hasSelectedRackTile,
  onCellClick,
  onDropRackTile,
  onMoveDraftTile,
}: ScrabbleBoardProps) {
  const [dragHoverKey, setDragHoverKey] = useState<string | null>(null);
  const skin = getBoardSkin(skinId);
  const pal = skin.scrabble;

  const draftMap = new Map(draftPlacements.map((p) => [`${p.row},${p.col}`, p]));
  const lastTurnSet = new Set(lastTurnPlacements.map((p) => `${p.row},${p.col}`));
  const hintMap = new Map(hintPlacements.map((h) => [`${h.row},${h.col}`, h.letter]));

  return (
    <div className={`mx-auto w-full min-w-[280px] select-none ${fullScreen
      ? "max-w-[min(760px,calc(100vw-24px),calc(100dvh-190px))]"
      : "max-w-[min(600px,calc(100vh-260px))]"}`}>
      <div
        data-testid="scrabble-board-frame"
        data-skin={skin.id}
        className={`rounded-xl border p-2 transition-colors duration-200 sm:p-2.5 ${pal.frameClass}`}
      >
        <div className="mb-1 grid grid-cols-[18px_1fr] gap-1">
          <div />
          <div className={`grid grid-cols-[repeat(15,minmax(0,1fr))] text-center font-mono text-[9px] sm:text-[10px] ${pal.coordClass}`}>
            {COL_LABELS.map((lbl) => (
              <span key={lbl}>{lbl}</span>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-[18px_1fr] gap-1">
          <div className={`grid grid-rows-[repeat(15,minmax(0,1fr))] items-center pr-0.5 text-right font-mono text-[9px] sm:text-[10px] ${pal.coordClass}`}>
            {Array.from({ length: 15 }, (_, i) => (
              <span key={i}>{i + 1}</span>
            ))}
          </div>

          <div
            role="grid"
            aria-label="15 by 15 Scrabble board"
            className={`grid aspect-square w-full grid-cols-[repeat(15,minmax(0,1fr))] gap-[2px] rounded-md p-[2px] transition-colors duration-200 ${pal.gridBgClass}`}
          >
            {board.map((rowArr, r) =>
              rowArr.map((cell, c) => {
                const key = `${r},${c}`;
                const draft = draftMap.get(key);
                const tile = draft ? draft.tile : cell.tile;
                const isDraft = Boolean(draft);
                const isLastTurn = lastTurnSet.has(key);
                const hintLetter = !tile ? hintMap.get(key) : undefined;
                const isDragHover = dragHoverKey === key && !tile;
                const prem = pal.premium[cell.premium];

                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!canInteract}
                    draggable={canInteract && isDraft}
                    onClick={() => onCellClick(r, c)}
                    onDragStart={(e) => {
                      if (!canInteract || !isDraft) return;
                      e.dataTransfer.setData("text/plain", `draft:${r},${c}`);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => {
                      if (canInteract && !tile) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragHoverKey !== key) setDragHoverKey(key);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragHoverKey === key) setDragHoverKey(null);
                    }}
                    onDrop={(e) => {
                      setDragHoverKey(null);
                      if (!canInteract || tile) return;
                      e.preventDefault();
                      const raw = e.dataTransfer.getData("text/plain");
                      if (!raw) return;
                      if (raw.startsWith("draft:") && onMoveDraftTile) {
                        const [fr, fc] = raw.slice(6).split(",").map(Number);
                        if (Number.isFinite(fr) && Number.isFinite(fc)) {
                          onMoveDraftTile(fr, fc, r, c);
                        }
                      } else if (onDropRackTile) {
                        onDropRackTile(r, c, raw);
                      }
                    }}
                    aria-label={`Square ${COL_LABELS[c]}${r + 1}${
                      tile
                        ? ` with tile ${getEffectiveLetter(tile)}`
                        : hintLetter
                          ? ` hint ${hintLetter}`
                          : cell.premium !== "NONE"
                            ? ` ${cell.premium}`
                            : ""
                    }`}
                    className={`relative flex aspect-square items-center justify-center rounded-[3px] transition-all duration-150 focus-visible:outline-2 ${pal.focusOutlineClass} ${
                      tile
                        ? isDraft
                          ? `${pal.tileDraftClass} animate-tile-pop cursor-grab active:cursor-grabbing`
                          : isLastTurn
                            ? `${pal.tileLastTurnClass} animate-tile-pop`
                            : pal.tileCommittedClass
                        : isDragHover
                          ? `${pal.dragHoverClass} z-10 scale-105`
                          : hintLetter
                            ? pal.hintCellClass
                            : `${prem.bg} ${
                                canInteract && hasSelectedRackTile
                                  ? "cursor-pointer hover:brightness-125"
                                  : canInteract
                                    ? "hover:brightness-110"
                                    : ""
                              }`
                    }`}
                  >
                    {tile ? (
                      <>
                        <span
                          className={`font-display text-[11px] font-bold leading-none sm:text-sm md:text-base ${
                            tile.isBlank ? pal.tileBlankLetterClass : pal.tileLetterClass
                          }`}
                        >
                          {getEffectiveLetter(tile)}
                        </span>
                        <span
                          className={`absolute right-[2px] bottom-[1px] font-mono text-[7px] font-bold leading-none sm:text-[9px] ${pal.tilePointsClass}`}
                        >
                          {tile.isBlank ? 0 : tile.points}
                        </span>
                      </>
                    ) : hintLetter ? (
                      <span className={`font-display text-[11px] font-bold opacity-95 sm:text-sm ${pal.hintLetterClass}`}>
                        {hintLetter}
                      </span>
                    ) : (
                      <span className={`font-mono text-[7px] font-semibold tracking-tight sm:text-[9px] ${prem.text}`}>
                        {prem.label}
                      </span>
                    )}
                  </button>
                );
              }),
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
