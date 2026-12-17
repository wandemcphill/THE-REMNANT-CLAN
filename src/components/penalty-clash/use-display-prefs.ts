"use client";

import { useCallback, useEffect, useState } from "react";

const KEY_LOW = "trc-pc-low-data";
const KEY_MUTE = "trc-pc-muted";

/**
 * Persisted quality + audio preferences. `lowData` is the quality tier: the 3D scene is always real WebGL, but low data
 * reduces render cost (the engine rebuilds only when this flips). Defaults honour the browser's Save-Data hint.
 */
export function usePcDisplayPrefs() {
  const [lowData, setLowData] = useState(false);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    try {
      const storedLow = window.localStorage.getItem(KEY_LOW);
      if (storedLow !== null) setLowData(storedLow === "1");
      else {
        const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
        if (conn?.saveData) setLowData(true);
      }
      setMuted(window.localStorage.getItem(KEY_MUTE) === "1");
    } catch {
      /* storage unavailable: keep defaults */
    }
  }, []);

  const toggleLowData = useCallback(() => {
    setLowData((v) => {
      try {
        window.localStorage.setItem(KEY_LOW, v ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !v;
    });
  }, []);

  const toggleMuted = useCallback(() => {
    setMuted((v) => {
      try {
        window.localStorage.setItem(KEY_MUTE, v ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !v;
    });
  }, []);

  return { lowData, muted, toggleLowData, toggleMuted };
}
