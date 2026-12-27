"use client";

import { Crown } from "lucide-react";
import type { BoardCoord, CheckersMove, CheckersPiece } from "@/lib/games/checkers/types";
import { isDarkSquare } from "@/lib/games/checkers/engine";
import { type BoardSkinId, DEFAULT_BOARD_SKIN, getBoardSkin } from "@/lib/board-games/skins";

interface CheckersBoard2DProps {
  board: Array<Array<CheckersPiece | null>>;
  boardSize: 8 | 10;
  selectedCoord: BoardCoord | null;
  legalMoves: CheckersMove[];
  lastMove: CheckersMove | null;
  flipped?: boolean;
  fullScreen?: boolean;
  hintMove?: CheckersMove | null;
  skinId?: BoardSkinId;
  canInteract: boolean;
  onSquareClick: (row: number, col: number) => void;
}

export function CheckersBoard2D({
  board,
  boardSize,
  selectedCoord,
  legalMoves,
  lastMove,
  flipped = false,
  fullScreen = false,
  hintMove = null,
  skinId = DEFAULT_BOARD_SKIN,
  canInteract,
  onSquareClick,
}: CheckersBoard2DProps) {
  const skin = getBoardSkin(skinId);
  const pal = skin.checkers2d;

  const hasMandatoryCapture = legalMoves.some((m) => m.captured.length > 0);
  const movableOriginSet = new Set(legalMoves.map((m) => `${m.from.row},${m.from.col}`));

  const selectedMoves = selectedCoord
    ? legalMoves.filter((m) => m.from.row === selectedCoord.row && m.from.col === selectedCoord.col)
    : [];
  const targetDestMap = new Map(selectedMoves.map((m) => [`${m.to.row},${m.to.col}`, m]));
  const intermediateHopSet = new Set<string>();
  for (const m of selectedMoves) {
    if (m.path.length > 1) {
      for (let i = 0; i < m.path.length - 1; i++) {
        intermediateHopSet.add(`${m.path[i].row},${m.path[i].col}`);
      }
    }
  }

  const lastFromKey = lastMove ? `${lastMove.from.row},${lastMove.from.col}` : "";
  const lastToKey = lastMove ? `${lastMove.to.row},${lastMove.to.col}` : "";
  const lastCapSet = new Set((lastMove?.captured ?? []).map((c) => `${c.row},${c.col}`));

  const hintFromKey = hintMove ? `${hintMove.from.row},${hintMove.from.col}` : "";
  const hintToKey = hintMove ? `${hintMove.to.row},${hintMove.to.col}` : "";

  const files = Array.from({ length: boardSize }, (_, i) => String.fromCharCode(97 + i));

  return (
    <div className={`mx-auto w-full select-none ${fullScreen
      ? "max-w-[min(900px,calc(100vw-24px),calc(100dvh-240px))]"
      : "max-w-[620px]"}`}>
      <div
        data-testid="checkers-2d-frame"
        data-skin={skin.id}
        className={`rounded-2xl border p-2.5 transition-colors duration-200 sm:p-4 ${pal.frameClass}`}
      >
        <div
          role="grid"
          aria-label={`${boardSize} by ${boardSize} Checkers board`}
          className={`grid aspect-square w-full overflow-hidden rounded-lg border-2 transition-colors duration-200 ${pal.boardBorderClass}`}
          style={{
            gridTemplateColumns: `repeat(${boardSize}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${boardSize}, minmax(0, 1fr))`,
            transform: flipped ? "rotate(180deg)" : undefined,
          }}
        >
          {board.map((rowArr, r) =>
            rowArr.map((piece, c) => {
              const darkSq = isDarkSquare(r, c);
              const key = `${r},${c}`;
              const isSelected = selectedCoord?.row === r && selectedCoord?.col === c;
              const isMovableOrigin = canInteract && movableOriginSet.has(key);
              const targetMove = targetDestMap.get(key);
              const isHop = intermediateHopSet.has(key);
              const isLastFrom = key === lastFromKey;
              const isLastTo = key === lastToKey;
              const isLastHighlight = isLastFrom || isLastTo;
              const wasCaptured = lastCapSet.has(key);
              const isHintFrom = key === hintFromKey;
              const isHintTo = key === hintToKey;

              return (
                <button
                  key={key}
                  type="button"
                  disabled={!canInteract || !darkSq}
                  onClick={() => onSquareClick(r, c)}
                  style={{ transform: flipped ? "rotate(180deg)" : undefined }}
                  aria-pressed={isSelected}
                  aria-label={`Square ${files[c]}${boardSize - r}${
                    piece
                      ? `, ${piece.color} ${piece.isKing ? "king" : "piece"}`
                      : targetMove
                        ? targetMove.captured.length > 0
                          ? `, capture landing (${targetMove.captured.length} jumps)`
                          : ", legal destination"
                        : isHintTo
                          ? ", recommended engine hint destination"
                          : ""
                  }`}
                  className={`relative flex items-center justify-center transition-colors duration-200 focus-visible:outline-2 ${pal.focusOutlineClass} ${
                    darkSq
                      ? isSelected
                        ? pal.selectedSquareClass
                        : isHintFrom || isHintTo
                          ? pal.hintSquareClass
                          : isLastHighlight
                            ? pal.lastMoveSquareClass
                            : pal.darkSquareClass
                      : pal.lightSquareClass
                  } ${targetMove ? `cursor-pointer ${pal.targetHoverClass}` : isMovableOrigin ? "cursor-pointer" : ""}`}
                >
                  {c === 0 ? (
                    <span
                      className={`absolute top-0.5 left-1 font-mono text-[8px] font-semibold opacity-70 sm:text-[10px] ${
                        darkSq ? pal.darkCoordClass : pal.lightCoordClass
                      }`}
                    >
                      {boardSize - r}
                    </span>
                  ) : null}
                  {r === boardSize - 1 ? (
                    <span
                      className={`absolute right-1 bottom-0.5 font-mono text-[8px] font-semibold opacity-70 sm:text-[10px] ${
                        darkSq ? pal.darkCoordClass : pal.lightCoordClass
                      }`}
                    >
                      {files[c]}
                    </span>
                  ) : null}

                  {wasCaptured && !piece ? (
                    <span
                      key={`cap_${lastToKey}_${key}`}
                      className="h-7 w-7 rounded-full border-[3px] border-rose-300/95 bg-rose-400/10 shadow-[0_0_18px_rgba(251,113,133,0.7)] animate-capture-burst"
                    />
                  ) : null}

                  {isHintTo && !piece && !targetMove ? (
                    <span className="h-5 w-5 rounded-full border-2 border-sky-300 bg-sky-400/35 shadow-md sm:h-6 sm:w-6" />
                  ) : null}

                  {isHop && !targetMove ? (
                    <span className="h-3 w-3 rounded-full bg-amber-300/60 ring-2 ring-amber-200/40" />
                  ) : null}

                  {targetMove ? (
                    <span
                      className={`flex items-center justify-center rounded-full transition-transform duration-150 ${
                        targetMove.captured.length > 0
                          ? `h-7 w-7 font-mono text-[10px] font-bold sm:h-9 sm:w-9 ${pal.captureTargetClass}`
                          : `h-4 w-4 sm:h-5 sm:w-5 ${pal.normalTargetClass}`
                      }`}
                    >
                      {targetMove.captured.length > 1 ? `×${targetMove.captured.length}` : ""}
                    </span>
                  ) : null}

                  {piece ? (
                    <div
                      key={`${piece.id}_${isLastTo ? lastToKey : "static"}`}
                      className={`relative flex h-[78%] w-[78%] items-center justify-center rounded-full shadow-lg transition-transform duration-200 ${
                        piece.color === "dark" ? pal.darkPieceClass : pal.lightPieceClass
                      } ${isLastTo ? "animate-piece-land" : ""} ${
                        isSelected ? `scale-108 ${pal.selectedPieceRingClass}` : ""
                      } ${isHintFrom ? "ring-3 ring-sky-300" : ""} ${
                        isMovableOrigin && !isSelected
                          ? hasMandatoryCapture
                            ? "ring-2 ring-amber-400 ring-offset-1 ring-offset-black/40"
                            : "ring-2 ring-emerald-300/90 ring-offset-1 ring-offset-black/40"
                          : ""
                      }`}
                    >
                      <div
                        className={`flex h-[72%] w-[72%] items-center justify-center rounded-full border ${
                          piece.color === "dark" ? pal.darkInnerRingClass : pal.lightInnerRingClass
                        }`}
                      >
                        {piece.isKing ? (
                          <Crown
                            className={`h-[62%] w-[62%] animate-crown-rise ${
                              piece.color === "dark" ? pal.darkCrownClass : pal.lightCrownClass
                            }`}
                          />
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </button>
              );
            }),
          )}
        </div>
      </div>
    </div>
  );
}
