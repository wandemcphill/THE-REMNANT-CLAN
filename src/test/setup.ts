import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { initQuestionBankDiskReader } from "@/lib/quiz-arena/question-bank-disk";

if (typeof window !== "undefined" && typeof window.PointerEvent === "undefined") {
  class VitestPointerEvent extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? "touch";
      this.isPrimary = init.isPrimary ?? true;
    }
  }

  Object.defineProperty(window, "PointerEvent", {
    configurable: true,
    writable: true,
    value: VitestPointerEvent,
  });
}


initQuestionBankDiskReader();

afterEach(() => {
  cleanup();
});
