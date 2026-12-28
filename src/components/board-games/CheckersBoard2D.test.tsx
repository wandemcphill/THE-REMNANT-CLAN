/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CheckersBoard2D } from "./CheckersBoard2D";
import { getLegalCheckersMoves, createInitialCheckersBoard } from "@/lib/games/checkers/engine";
import { getCheckersRuleset } from "@/lib/games/checkers/rulesets";

function setup() {
  const boardSize = 8 as const;
  const ruleset = getCheckersRuleset("english_american");
  const board = createInitialCheckersBoard(ruleset);
  const legalMoves = getLegalCheckersMoves(board, "dark", "english_american");
  const move = legalMoves[0];
  if (!move) throw new Error("Expected an opening legal Checkers move");
  const squareName = ({ row, col }: { row: number; col: number }) =>
    String.fromCharCode(97 + col) + String(boardSize - row);
  return { board, boardSize, legalMoves, move, squareName };
}

describe("CheckersBoard2D multiplayer interactions", () => {
  it("lets the active player select a legal piece and tap its legal destination", () => {
    const { board, boardSize, legalMoves, move, squareName } = setup();
    const onSquareClick = vi.fn();

    const { rerender } = render(
      <CheckersBoard2D
        board={board}
        boardSize={boardSize}
        selectedCoord={null}
        legalMoves={legalMoves}
        lastMove={null}
        canInteract
        onSquareClick={onSquareClick}
      />,
    );

    const originName = squareName(move.from);
    const origin = screen.getByRole("button", {
      name: `Square ${originName}, dark piece`,
    });
    expect(origin).toBeEnabled();
    fireEvent.click(origin);
    expect(onSquareClick).toHaveBeenLastCalledWith(move.from.row, move.from.col);

    rerender(
      <CheckersBoard2D
        board={board}
        boardSize={boardSize}
        selectedCoord={move.from}
        legalMoves={legalMoves}
        lastMove={null}
        canInteract
        onSquareClick={onSquareClick}
      />,
    );

    const destinationName = squareName(move.to);
    const destination = screen.getByRole("button", {
      name: `Square ${destinationName}, legal destination`,
    });
    expect(destination).toBeEnabled();
    fireEvent.click(destination);
    expect(onSquareClick).toHaveBeenLastCalledWith(move.to.row, move.to.col);
  });

  it("expands for fullscreen while keeping Checkers squares interactive", () => {
    const { board, boardSize, legalMoves, move } = setup();
    const onSquareClick = vi.fn();
    render(
      <CheckersBoard2D
        board={board}
        boardSize={boardSize}
        selectedCoord={null}
        legalMoves={legalMoves}
        lastMove={null}
        fullScreen
        canInteract
        onSquareClick={onSquareClick}
      />,
    );

    const frame = screen.getByTestId("checkers-2d-frame");
    expect(frame.parentElement?.className).toContain("max-w-[min(900px,calc(100vw-24px),calc(100dvh-240px))]");
    const origin = screen.getByRole("button", {
      name: `Square ${String.fromCharCode(97 + move.from.col)}${boardSize - move.from.row}, dark piece`,
    });
    expect(origin).toBeEnabled();
    fireEvent.click(origin);
    expect(onSquareClick).toHaveBeenCalledWith(move.from.row, move.from.col);
  });

  it("disables pieces and destinations while the opponent owns the turn", () => {
    const { board, boardSize, legalMoves, move, squareName } = setup();
    render(
      <CheckersBoard2D
        board={board}
        boardSize={boardSize}
        selectedCoord={move.from}
        legalMoves={legalMoves}
        lastMove={null}
        canInteract={false}
        onSquareClick={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", {
        name: `Square ${squareName(move.from)}, dark piece`,
      }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", {
        name: `Square ${squareName(move.to)}, legal destination`,
      }),
    ).toBeDisabled();
  });
});
