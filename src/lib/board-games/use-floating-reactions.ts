"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  canSendReaction,
  enqueueFloatingReaction,
  type FloatingReactionItem,
  pruneExpiredReactions,
  REACTION_COOLDOWN_MS,
} from "./reactions";
import { soundEngine } from "./sound-engine";

export function useFloatingReactions() {
  const [reactions, setReactions] = useState<FloatingReactionItem[]>([]);
  const [cooldownActive, setCooldownActive] = useState(false);
  const lastSentRef = useRef<number>(0);
  const timersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  const spawnReaction = useCallback(
    (input: {
      id?: string;
      emoji: string;
      senderName: string;
      senderRole?: "player" | "spectator" | "system";
      silent?: boolean;
    }) => {
      const now = Date.now();
      let durationMs = 2100;
      setReactions((prev) => {
        const { nextQueue, item } = enqueueFloatingReaction(prev, input, now);
        durationMs = item.durationMs;
        return nextQueue;
      });
      if (!input.silent) {
        soundEngine.playReactionPop();
      }
      const timerId = window.setTimeout(() => {
        timersRef.current.delete(timerId);
        setReactions((prev) => pruneExpiredReactions(prev, Date.now()));
      }, durationMs + 80);
      timersRef.current.add(timerId);
    },
    [],
  );

  const tryTriggerCooldown = useCallback((): boolean => {
    const now = Date.now();
    if (!canSendReaction(lastSentRef.current, now, REACTION_COOLDOWN_MS)) {
      return false;
    }
    lastSentRef.current = now;
    setCooldownActive(true);
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      setCooldownActive(false);
    }, REACTION_COOLDOWN_MS);
    timersRef.current.add(id);
    return true;
  }, []);

  const clearReactions = useCallback(() => {
    setReactions([]);
  }, []);

  return {
    reactions,
    cooldownActive,
    spawnReaction,
    tryTriggerCooldown,
    clearReactions,
  };
}
