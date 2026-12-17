// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DEFAULT_TRC_PREFERENCES, type TrcPreferenceStore } from "@/lib/gift-engine/shared/types";
import {
  __setGiftEnginePreferenceAdapter,
  getGiftEnginePreferences,
} from "@/lib/gift-engine/preferences/gift-engine-preferences";
import { GiftEnginePreferenceControls } from "./GiftEnginePreferenceControls";

afterEach(cleanup);

describe("GiftEnginePreferenceControls", () => {
  it("toggles mute, low-data, reduced motion and quality through the shared store", () => {
    let saved = { ...DEFAULT_TRC_PREFERENCES };
    __setGiftEnginePreferenceAdapter({
      getPreferences: () => saved,
      savePreferences: (n: typeof saved) => {
        saved = n;
      },
    } as unknown as TrcPreferenceStore);

    render(<GiftEnginePreferenceControls />);
    const sounds = screen.getByRole("switch", { name: "Gift sounds" }) as HTMLInputElement;
    expect(sounds.checked).toBe(false);
    fireEvent.click(sounds);
    expect(getGiftEnginePreferences().muted).toBe(false);

    fireEvent.click(screen.getByRole("switch", { name: "Low data" }));
    fireEvent.click(screen.getByRole("switch", { name: "Reduce motion" }));
    fireEvent.change(screen.getByLabelText("Animation quality"), { target: { value: "low" } });
    expect(saved).toMatchObject({ lowData: true, reducedMotion: true, animationQuality: "low", muted: false });
  });
});