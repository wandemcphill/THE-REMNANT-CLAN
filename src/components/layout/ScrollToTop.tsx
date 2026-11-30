"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

export function ScrollToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    function onScroll() {
      setVisible(window.scrollY > 700);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      aria-label="Scroll to top"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      className="trc-fade-in fixed bottom-24 right-4 lg:bottom-6 lg:right-6 z-30 flex h-10 w-10 items-center justify-center rounded-full border border-amber-400/50 bg-[#0b0b12]/90 text-amber-300 shadow-xl backdrop-blur hover:bg-amber-400/20 cursor-pointer"
    >
      <ArrowUp className="h-4 w-4" />
    </button>
  );
}
