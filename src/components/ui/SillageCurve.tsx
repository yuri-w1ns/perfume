"use client";

import { useEffect, useRef, useState } from "react";
import { scrollStore } from "@/lib/scrollStore";

type TierKey = "top" | "heart" | "base";

const TIERS: {
  key: TierKey;
  label: string;
  window: string;
  projection: string;
  dotX: number;
  dotY: number;
}[] = [
  { key: "top", label: "TOP", window: "00 — 04H", projection: "Radiant · Arm's Length", dotX: 62, dotY: 16 },
  { key: "heart", label: "HEART", window: "04 — 09H", projection: "Smoked Core · Intimate", dotX: 158, dotY: 28 },
  { key: "base", label: "BASE", window: "09 — 14H+", projection: "Skin Velvet · Lingering", dotX: 248, dotY: 54 },
];

export default function SillageCurve() {
  const [selected, setSelected] = useState<TierKey | null>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const haloRef = useRef<SVGCircleElement>(null);
  const activeRef = useRef<TierKey | null>(null);

  const setActiveTier = (tier: TierKey | null) => {
    activeRef.current = tier;
    setSelected(tier);
  };

  useEffect(() => {
    let rafId = 0;
    const updateDot = () => {
      if (activeRef.current) {
        const tier = TIERS.find((t) => t.key === activeRef.current)!;
        if (dotRef.current) {
          dotRef.current.setAttribute("cx", String(tier.dotX));
          dotRef.current.setAttribute("cy", String(tier.dotY));
        }
        if (haloRef.current) {
          haloRef.current.setAttribute("cx", String(tier.dotX));
          haloRef.current.setAttribute("cy", String(tier.dotY));
        }
      } else {
        const p = scrollStore.progress;
        const local = Math.max(0, Math.min(1, (p - 0.46) / 0.14));
        const x = 18 + local * 264;
        const y =
          local < 0.28
            ? 46 - Math.sin((local / 0.28) * (Math.PI / 2)) * 31
            : 15 + Math.pow((local - 0.28) / 0.72, 1.35) * 44;
        if (dotRef.current) {
          dotRef.current.setAttribute("cx", x.toFixed(1));
          dotRef.current.setAttribute("cy", y.toFixed(1));
        }
        if (haloRef.current) {
          haloRef.current.setAttribute("cx", x.toFixed(1));
          haloRef.current.setAttribute("cy", y.toFixed(1));
        }
      }
      rafId = window.requestAnimationFrame(updateDot);
    };
    rafId = window.requestAnimationFrame(updateDot);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const activeTier = selected
    ? TIERS.find((t) => t.key === selected) ?? TIERS[1]
    : null;

  return (
    <div className="pointer-events-auto mt-3 rounded-sm border border-ivory/10 bg-obsidian/74 p-3.5 backdrop-blur-md">
      <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.24em]">
        <span className="text-gold">Sillage Curve</span>
        <span id="sillage-readout" className="text-ivory/65 tabular-nums">
          {activeTier ? activeTier.projection : "00H → 14H"}
        </span>
      </div>

      <svg
        viewBox="0 0 300 72"
        className="mt-2 h-14 w-full overflow-visible"
        role="img"
        aria-label="Sillage projection curve over 14 hours"
      >
        <defs>
          <linearGradient id="sillageFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#D4A373" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#D4A373" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Baseline hairlines */}
        <line x1="12" y1="64" x2="288" y2="64" stroke="rgba(244,241,234,0.14)" strokeWidth="1" />
        <line x1="100" y1="8" x2="100" y2="64" stroke="rgba(244,241,234,0.08)" strokeDasharray="2 3" />
        <line x1="196" y1="8" x2="196" y2="64" stroke="rgba(244,241,234,0.08)" strokeDasharray="2 3" />

        {/* Area fill */}
        <path
          d="M 18 64 L 18 46 C 36 30, 50 14, 78 16 C 122 19, 152 26, 196 40 C 232 50, 260 56, 282 59 L 282 64 Z"
          fill="url(#sillageFill)"
        />

        {/* Projection curve */}
        <path
          d="M 18 46 C 36 30, 50 14, 78 16 C 122 19, 152 26, 196 40 C 232 50, 260 56, 282 59"
          fill="none"
          stroke="#D4A373"
          strokeWidth="1.5"
        />

        {/* Live tracking node */}
        <circle ref={haloRef} cx="158" cy="28" r="7" fill="rgba(212,163,115,0.22)" />
        <circle ref={dotRef} cx="158" cy="28" r="3" fill="#FFE0B0" stroke="#0A0A0C" strokeWidth="1" />
      </svg>

      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
        {TIERS.map((tier) => {
          const isActive = selected === tier.key;
          return (
            <button
              key={tier.key}
              id={`sillage-tier-${tier.key}`}
              type="button"
              data-cursor="pointer"
              aria-pressed={isActive}
              onMouseEnter={() => setActiveTier(tier.key)}
              onMouseLeave={() => setActiveTier(null)}
              onFocus={() => setActiveTier(tier.key)}
              onBlur={() => setActiveTier(null)}
              onClick={() => setActiveTier(tier.key)}
              className={`rounded-sm border px-2 py-1.5 text-left font-mono transition-colors ${
                isActive
                  ? "border-gold/70 bg-gold/15 text-ivory"
                  : "border-ivory/10 bg-obsidian/40 text-ivory/55 hover:border-ivory/30 hover:text-ivory/85"
              }`}
            >
              <div className="text-[9px] tracking-[0.22em]">{tier.label}</div>
              <div className="mt-0.5 text-[8px] text-ivory/45">{tier.window}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
