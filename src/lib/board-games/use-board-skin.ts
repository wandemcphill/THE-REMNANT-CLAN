"use client";

import { useCallback, useEffect, useState } from "react";
import {
  type BoardSkinConfig,
  type BoardSkinId,
  DEFAULT_BOARD_SKIN,
  getBoardSkin,
  isValidBoardSkinId,
  loadSavedBoardSkin,
  saveBoardSkin,
} from "./skins";

const SKIN_EVENT = "trc:board-skin-change";

export function useBoardSkin(): {
  skinId: BoardSkinId;
  skin: BoardSkinConfig;
  setSkinId: (next: BoardSkinId) => void;
} {
  const [skinId, setSkinIdState] = useState<BoardSkinId>(DEFAULT_BOARD_SKIN);

  useEffect(() => {
    setSkinIdState(loadSavedBoardSkin(window.localStorage));
    const onSkinChange = (e: Event) => {
      const detail = (e as CustomEvent<BoardSkinId>).detail;
      if (isValidBoardSkinId(detail)) {
        setSkinIdState(detail);
      }
    };
    window.addEventListener(SKIN_EVENT, onSkinChange);
    return () => window.removeEventListener(SKIN_EVENT, onSkinChange);
  }, []);

  const setSkinId = useCallback((next: BoardSkinId) => {
    setSkinIdState(next);
    if (typeof window !== "undefined") {
      saveBoardSkin(next, window.localStorage);
      window.dispatchEvent(new CustomEvent<BoardSkinId>(SKIN_EVENT, { detail: next }));
    }
  }, []);

  return {
    skinId,
    skin: getBoardSkin(skinId),
    setSkinId,
  };
}
