"use client";

import { useEffect, useRef, useState } from "react";
import {
  EDITION_LIST,
  setPreviewEdition,
  type EditionId,
} from "@/lib/scrollStore";

interface EclipseFooterProps {
  activeEdition: EditionId;
  onRewind: () => void;
}

function formatClock(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date());
  } catch {
    return "--:--:--";
  }
}

export default function EclipseFooter({
  activeEdition,
  onRewind,
}: EclipseFooterProps) {
  const [parisTime, setParisTime] = useState("--:--:--");
  const [kyotoTime, setKyotoTime] = useState("--:--:--");
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const wordmarkWrapRef = useRef<HTMLDivElement>(null);
  const pinnedEditionRef = useRef<EditionId | null>(null);

  useEffect(() => {
    const updateClocks = () => {
      setParisTime(formatClock("Europe/Paris"));
      setKyotoTime(formatClock("Asia/Tokyo"));
    };
    updateClocks();
    const id = window.setInterval(updateClocks, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Cursor-following amber flashlight spotlight over colossal NOCTURNE wordmark (zero React state!)
  useEffect(() => {
    const el = wordmarkWrapRef.current;
    if (!el) return;

    const handleMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      el.style.setProperty("--mx", `${x.toFixed(1)}%`);
      el.style.setProperty("--my", `${y.toFixed(1)}%`);
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    return () => window.removeEventListener("pointermove", handleMove);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes("@")) return;
    setSubmitted(true);
    setEmail("");
  };

  return (
    <footer
      aria-label="Maison Nocturne Eclipse Footer"
      className="pointer-events-none flex h-[100dvh] w-full flex-col justify-between px-4 pb-4 pt-20 sm:px-10 sm:pb-6 sm:pt-24 lg:px-16"
    >
      {/* TOP STRIP: Live Paris & Kyoto Atelier Clocks + Rewind CTA */}
      <div className="pointer-events-auto flex items-center justify-between gap-2 border-t border-ivory/10 pt-3 font-mono text-[8px] uppercase tracking-[0.2em] text-ivory/60 sm:text-[10px] sm:tracking-[0.26em]">
        <div className="flex items-center gap-3 sm:gap-8">
          <div className="flex items-center gap-1.5 tabular-nums sm:gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-gold/80" />
            <span className="text-ivory/40">PAR</span>
            <span className="text-ivory/85">{parisTime}</span>
          </div>
          <div className="flex items-center gap-1.5 tabular-nums sm:gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-ivory/35" />
            <span className="text-ivory/40">KYO</span>
            <span className="text-ivory/85">{kyotoTime}</span>
          </div>
        </div>

        <button
          id="rewind-act-1-btn"
          type="button"
          data-cursor="pointer"
          onClick={() => {
            pinnedEditionRef.current = null;
            setPreviewEdition(4);
            onRewind();
          }}
          className="flex shrink-0 items-center gap-1.5 rounded-full border border-ivory/20 bg-obsidian/75 px-3 py-1.5 text-[8px] tracking-[0.2em] text-ivory/90 backdrop-blur-sm transition-colors hover:border-gold hover:text-gold sm:gap-2 sm:px-3.5 sm:text-[10px] sm:tracking-[0.24em]"
        >
          <span>↑</span>
          <span className="sm:hidden">Rewind</span>
          <span className="hidden sm:inline">Rewind to Act I</span>
        </button>
      </div>

      {/* MID SPLIT: Collection №01-№04 Live Hover Preview (left) & Private Allocation (right) */}
      <div className="my-auto grid w-full grid-cols-1 items-center gap-3 lg:grid-cols-12 lg:gap-8">
        {/* Left: Collection Preview */}
        <div
          className="pointer-events-auto lg:col-span-4"
          onMouseLeave={() => setPreviewEdition(pinnedEditionRef.current ?? 4)}
        >
          <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.3em] text-gold">
            The Collection · Hover to Preview
          </p>
          <ul className="divide-y divide-ivory/10 rounded-sm border border-ivory/12 bg-obsidian/84 px-3.5 backdrop-blur-md lg:rounded-none lg:border-x-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none">
            {EDITION_LIST.map((ed) => {
              const isSelected = activeEdition === ed.id;
              return (
                <li key={ed.id}>
                  <button
                    id={`edition-preview-${ed.id}`}
                    type="button"
                    data-cursor="pointer"
                    onMouseEnter={() => setPreviewEdition(ed.id)}
                    onFocus={() => setPreviewEdition(ed.id)}
                    onClick={() => {
                      pinnedEditionRef.current = ed.id;
                      setPreviewEdition(ed.id);
                    }}
                    className="group flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors sm:py-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-ivory/25 transition-transform duration-300 group-hover:scale-125"
                        style={{ backgroundColor: ed.mid }}
                      />
                      <span className="font-mono text-[10px] tracking-[0.18em] text-ivory/45">
                        {ed.numeral}
                      </span>
                      <span
                        className={`truncate font-serif text-lg tracking-[0.06em] transition-colors sm:text-xl ${
                          isSelected
                            ? "text-ivory"
                            : "text-ivory/65 group-hover:text-ivory"
                        }`}
                      >
                        {ed.name}
                      </span>
                    </div>
                    <span
                      className={`hidden font-mono text-[8px] uppercase tracking-[0.18em] transition-opacity xl:inline ${
                        isSelected ? "text-gold opacity-100" : "text-ivory/35 opacity-60"
                      }`}
                    >
                      {isSelected ? "Active" : "Preview"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Center spacer framing the monumental 3D silhouette bottle */}
        <div className="hidden lg:col-span-4 lg:block" />

        {/* Right: Private Allocation Batch №04 */}
        <div className="pointer-events-auto lg:col-span-4 lg:text-right">
          <div className="rounded-sm border border-ivory/12 bg-obsidian/84 p-4 backdrop-blur-md lg:ml-auto lg:max-w-sm lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
            <p className="font-mono text-[9px] uppercase tracking-[0.3em] text-gold">
              Private Allocation · Batch № 04
            </p>
            <p className="mt-2 font-serif text-xl font-light leading-snug text-ivory sm:text-2xl">
              Reserve first access to numbered seasonal pours.
            </p>

            {submitted ? (
              <p
                role="status"
                className="mt-4 border-t border-gold/40 pt-3 font-mono text-[10px] uppercase tracking-[0.22em] text-gold"
              >
                ✓ Allocation Logged · Batch № 04
              </p>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="mt-4 flex items-center gap-2 border-b border-ivory/25 pb-2 focus-within:border-gold"
              >
                <label htmlFor="allocation-email" className="sr-only">
                  Email address for Private Allocation
                </label>
                <input
                  id="allocation-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ENTER EMAIL"
                  className="w-full bg-transparent font-mono text-[10px] tracking-[0.22em] text-ivory placeholder:text-ivory/35 focus:outline-none lg:text-right"
                />
                <button
                  id="allocation-submit-btn"
                  type="submit"
                  data-cursor="pointer"
                  className="shrink-0 font-mono text-[10px] uppercase tracking-[0.26em] text-gold transition-colors hover:text-ivory"
                >
                  Request
                </button>
              </form>
            )}

            <p className="mt-3 font-mono text-[9px] uppercase tracking-[0.22em] text-ivory/40">
              32% Extrait · Grasse / Kyoto · 247 Flacons
            </p>
          </div>
        </div>
      </div>

      {/* BOTTOM: Colossal Interactive Flashlight NOCTURNE Wordmark */}
      <div
        ref={wordmarkWrapRef}
        className="pointer-events-none relative w-full overflow-hidden pt-1 text-center"
        style={
          {
            "--mx": "50%",
            "--my": "50%",
          } as React.CSSProperties
        }
      >
        <div
          aria-hidden="true"
          className="select-none font-serif font-light uppercase leading-[0.84] tracking-[0.12em] text-[clamp(2.5rem,13.5vw,14.5rem)]"
          style={{
            backgroundImage:
              "radial-gradient(circle 280px at var(--mx) var(--my), rgba(255, 224, 176, 0.96) 0%, rgba(212, 163, 115, 0.62) 32%, rgba(244, 241, 234, 0.14) 72%, rgba(244, 241, 234, 0.08) 100%)",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
          }}
        >
          NOCTURNE
        </div>
        <div className="mt-1.5 flex items-center justify-between font-mono text-[8px] uppercase tracking-[0.28em] text-ivory/35 sm:text-[9px]">
          <span>© 2026 Maison Nocturne</span>
          <span>Saverglass Crystal · Paris</span>
        </div>
      </div>
    </footer>
  );
}
