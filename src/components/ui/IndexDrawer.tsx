"use client";

import { useEffect } from "react";
import { ACTS, setMenuOpen, type ActIndex } from "@/lib/scrollStore";

interface IndexDrawerProps {
  open: boolean;
  activeAct: ActIndex;
  onJumpToProgress: (progress: number) => void;
}

export default function IndexDrawer({
  open,
  activeAct,
  onJumpToProgress,
}: IndexDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chapter Index"
      className="fixed inset-0 z-50 flex flex-col justify-between bg-obsidian/94 px-6 py-7 backdrop-blur-md sm:px-12 sm:py-9"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-ivory/10 pb-5">
        <div className="flex items-baseline gap-3">
          <span className="font-serif text-xl tracking-[0.22em] text-ivory">
            NOCTURNE
          </span>
          <span className="font-mono text-[10px] tracking-[0.26em] text-gold">
            INDEX · 01 — 08
          </span>
        </div>

        <button
          id="index-close-btn"
          type="button"
          data-cursor="pointer"
          onClick={() => setMenuOpen(false)}
          className="rounded-full border border-ivory/20 px-4 py-2 font-mono text-[10px] uppercase tracking-[0.24em] text-ivory/85 transition-colors hover:border-gold hover:text-gold"
        >
          Close
        </button>
      </div>

      {/* 8-Act Editorial Grid */}
      <nav
        aria-label="Full chapter index"
        className="mx-auto my-auto grid w-full max-w-5xl grid-cols-1 gap-x-10 gap-y-2 py-6 sm:grid-cols-2 sm:gap-y-4"
      >
        {ACTS.map((act) => {
          const isCurrent = act.index === activeAct;
          return (
            <button
              key={act.code}
              type="button"
              data-cursor="pointer"
              onClick={() => {
                setMenuOpen(false);
                onJumpToProgress(act.scrollTarget);
              }}
              className="group flex items-baseline justify-between border-b border-ivory/10 py-3.5 text-left transition-colors hover:border-gold/55 sm:py-4"
            >
              <div className="flex items-baseline gap-4">
                <span
                  className={`font-mono text-[11px] tracking-[0.2em] ${
                    isCurrent ? "text-gold" : "text-ivory/40 group-hover:text-gold/80"
                  }`}
                >
                  {act.code}
                </span>
                <span
                  className={`font-serif text-2xl font-light tracking-[0.08em] transition-transform duration-300 group-hover:translate-x-1.5 sm:text-3xl ${
                    isCurrent ? "text-ivory" : "text-ivory/75 group-hover:text-ivory"
                  }`}
                >
                  {act.label}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="hidden font-mono text-[9px] uppercase tracking-[0.2em] text-ivory/40 sm:inline">
                  {act.lens}
                </span>
                <span
                  className={`h-1.5 w-1.5 rounded-full transition-colors ${
                    isCurrent
                      ? "bg-gold"
                      : "bg-ivory/15 group-hover:bg-gold/60"
                  }`}
                />
              </div>
            </button>
          );
        })}
      </nav>

      {/* Footer note */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ivory/10 pt-5 font-mono text-[9px] uppercase tracking-[0.26em] text-ivory/45">
        <span>Maison Nocturne · Paris / Kyoto</span>
        <span>Extrait de Parfum · 32% Concentration</span>
      </div>
    </div>
  );
}
