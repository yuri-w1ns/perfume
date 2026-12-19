"use client";

import { useEffect, useRef, useState } from "react";
import {
  CHAPTER_SCROLL_TARGETS,
  VOLUME_PRICE,
  scrollStore,
  setCapRemoved,
  setEngraving,
  setVolume,
  subscribeUI,
  triggerSpray,
  type BottleVolume,
  type ChapterIndex,
} from "@/lib/scrollStore";
import { audioEngine } from "@/lib/audio";

interface OverlayProps {
  onJumpToProgress: (progress: number) => void;
}

const CHAPTERS: { index: ChapterIndex; label: string }[] = [
  { index: 0, label: "TOP" },
  { index: 1, label: "HEART" },
  { index: 2, label: "BASE" },
  { index: 3, label: "BOTTLE" },
];

const BENEFITS = [
  {
    code: "01",
    value: "32%",
    title: "32% Extrait",
    desc: "Rare high-oil concentration anchored in natural resins for 14-hour architectural sillage.",
  },
  {
    code: "02",
    value: "180D",
    title: "180 Days Maceration",
    desc: "Cold-rested in darkened steel amphorae until smoked hinoki merges seamlessly with ambergris.",
  },
  {
    code: "03",
    value: "1.52",
    title: "Saverglass Crystal",
    desc: "Heavy French flacon with optical-grade thick base, chamfered monolith edges, and blackened brass cap.",
  },
];

const PYRAMID = [
  {
    tier: "TOP",
    range: "00 — 04H",
    title: "Incense & Citrus",
    notes: "Sicilian Bergamot · Crushed Black Pepper · Somalian Frankincense",
  },
  {
    tier: "HEART",
    range: "04 — 09H",
    title: "Smoked Hinoki",
    notes: "Charred Japanese Hinoki · Smoked Cade · Tuscan Orris Root",
  },
  {
    tier: "BASE",
    range: "09 — 14H+",
    title: "Resin & Amber",
    notes: "Aged Ambergris · Spanish Labdanum · Mysore Sandalwood",
  },
];

function bandOpacity(p: number, start: number, fullStart: number, fullEnd: number, end: number): number {
  if (p <= start || p >= end) return 0;
  if (p < fullStart) return (p - start) / (fullStart - start);
  if (p > fullEnd) return (end - p) / (end - fullEnd);
  return 1;
}

export default function Overlay({ onJumpToProgress }: OverlayProps) {
  const [volume, setVolumeState] = useState<BottleVolume>(scrollStore.volume);
  const [engraving, setEngravingState] = useState<string>(scrollStore.engraving);
  const [capRemoved, setCapRemovedState] = useState<boolean>(scrollStore.capRemoved);
  const [activeChapter, setActiveChapter] = useState<ChapterIndex>(scrollStore.activePhaseIndex);
  const [isFinale, setIsFinale] = useState<boolean>(scrollStore.isFinaleInteractive);
  const [muted, setMuted] = useState<boolean>(true);
  const [bagNotice, setBagNotice] = useState<string | null>(null);

  // DOM refs for silky 60fps scroll opacity/transform updates with ZERO React re-renders
  const heroWordmarkRef = useRef<HTMLDivElement>(null);
  const heroMetaRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLDivElement>(null);
  const storyCardRef = useRef<HTMLDivElement>(null);
  const pyramidRef = useRef<HTMLDivElement>(null);
  const pyramidTopRef = useRef<HTMLDivElement>(null);
  const pyramidHeartRef = useRef<HTMLDivElement>(null);
  const pyramidBaseRef = useRef<HTMLDivElement>(null);
  const benefitsRef = useRef<HTMLDivElement>(null);
  const benefitsCardRef = useRef<HTMLDivElement>(null);
  const finaleRef = useRef<HTMLDivElement>(null);
  const finaleCardRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncUI = () => {
      setVolumeState(scrollStore.volume);
      setEngravingState(scrollStore.engraving);
      setCapRemovedState(scrollStore.capRemoved);
      setActiveChapter(scrollStore.activePhaseIndex);
      setIsFinale(scrollStore.isFinaleInteractive);
    };
    const unsubscribe = subscribeUI(syncUI);
    return () => {
      unsubscribe();
      audioEngine.dispose();
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastProgress = -1;

    const updatePanels = () => {
      const p = scrollStore.progress;
      if (Math.abs(p - lastProgress) < 0.00015) {
        rafId = window.requestAnimationFrame(updatePanels);
        return;
      }
      lastProgress = p;

      // Vertical right progress line
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleY(${Math.max(0.02, p)})`;
      }

      // Giant behind-canvas Hero wordmark
      const heroOp = 1 - Math.min(1, Math.max(0, (p - 0.04) / 0.14));
      const heroVis = heroOp > 0.004 ? "visible" : "hidden";
      if (heroWordmarkRef.current) {
        heroWordmarkRef.current.style.opacity = String(heroOp);
        heroWordmarkRef.current.style.visibility = heroVis;
        heroWordmarkRef.current.style.transform = `translate3d(0, ${-p * 120}px, 0) scale(${1 + p * 0.08})`;
      }
      if (heroMetaRef.current) {
        heroMetaRef.current.style.opacity = String(heroOp);
        heroMetaRef.current.style.visibility = heroVis;
        heroMetaRef.current.style.transform = `translate3d(0, ${-p * 40}px, 0)`;
      }

      // Brand story (0.18 - 0.40)
      const storyOp = bandOpacity(p, 0.16, 0.24, 0.34, 0.41);
      if (storyRef.current) {
        storyRef.current.style.opacity = String(storyOp);
        storyRef.current.style.visibility = storyOp > 0.004 ? "visible" : "hidden";
        storyRef.current.style.transform = `translate3d(0, ${(1 - storyOp) * 24}px, 0)`;
      }
      if (storyCardRef.current) {
        storyCardRef.current.style.pointerEvents = storyOp > 0.35 ? "auto" : "none";
      }

      // Olfactory Pyramid (0.40 - 0.68)
      const pyrOp = bandOpacity(p, 0.38, 0.44, 0.59, 0.66);
      if (pyramidRef.current) {
        pyramidRef.current.style.opacity = String(pyrOp);
        pyramidRef.current.style.visibility = pyrOp > 0.004 ? "visible" : "hidden";
        pyramidRef.current.style.transform = `translate3d(0, ${(1 - pyrOp) * 18}px, 0)`;
      }
      if (pyramidTopRef.current) {
        const w = bandOpacity(p, 0.39, 0.44, 0.55, 0.65);
        pyramidTopRef.current.style.opacity = String(0.4 + w * 0.6);
      }
      if (pyramidHeartRef.current) {
        const w = bandOpacity(p, 0.44, 0.49, 0.59, 0.66);
        pyramidHeartRef.current.style.opacity = String(0.4 + w * 0.6);
      }
      if (pyramidBaseRef.current) {
        const w = bandOpacity(p, 0.49, 0.54, 0.62, 0.67);
        pyramidBaseRef.current.style.opacity = String(0.4 + w * 0.6);
      }

      // Benefits glassmorphism cards (0.68 - 0.84)
      const benOp = bandOpacity(p, 0.67, 0.72, 0.79, 0.84);
      if (benefitsRef.current) {
        benefitsRef.current.style.opacity = String(benOp);
        benefitsRef.current.style.visibility = benOp > 0.004 ? "visible" : "hidden";
        benefitsRef.current.style.transform = `translate3d(0, ${(1 - benOp) * 22}px, 0)`;
      }
      if (benefitsCardRef.current) {
        benefitsCardRef.current.style.pointerEvents = benOp > 0.35 ? "auto" : "none";
      }

      // Finale Configurator (0.84 - 1.00)
      const finOp = Math.min(1, Math.max(0, (p - 0.82) / 0.08));
      if (finaleRef.current) {
        finaleRef.current.style.opacity = String(finOp);
        finaleRef.current.style.visibility = finOp > 0.004 ? "visible" : "hidden";
        finaleRef.current.style.transform = `translate3d(0, ${(1 - finOp) * 20}px, 0)`;
      }
      if (finaleCardRef.current) {
        finaleCardRef.current.style.pointerEvents = finOp > 0.35 ? "auto" : "none";
      }

      rafId = window.requestAnimationFrame(updatePanels);
    };

    rafId = window.requestAnimationFrame(updatePanels);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handleToggleAudio = () => {
    const nextMuted = audioEngine.toggleMute();
    setMuted(nextMuted);
  };

  const handleSpray = () => {
    const wasRemoved = scrollStore.capRemoved;
    if (!wasRemoved) {
      audioEngine.playCapClick(true);
    }
    triggerSpray();
    window.setTimeout(() => {
      audioEngine.playSprayBurst();
    }, wasRemoved ? 0 : 120);
  };

  const handleReplaceCap = () => {
    audioEngine.playCapClick(false);
    setCapRemoved(false);
  };

  const handleCheckout = (itemLabel: string) => {
    setBagNotice(itemLabel);
    window.setTimeout(() => {
      setBagNotice((curr) => (curr === itemLabel ? null : curr));
    }, 3400);
  };

  return (
    <>
      {/* BEHIND-CANVAS HERO WORDMARK (z-10, framed visually behind glass bottle z-20) */}
      <div
        ref={heroWordmarkRef}
        className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center overflow-hidden px-4 sm:px-20 lg:px-28"
        style={{ willChange: "opacity, transform" }}
      >
        <h1 className="select-none text-center font-serif font-light uppercase leading-none tracking-[0.12em] sm:tracking-[0.15em] lg:tracking-[0.17em] text-ivory/90 text-[clamp(2.2rem,10.2vw,10.8rem)] -translate-y-[4vh]">
          NOCTURNE
        </h1>
      </div>

      {/* Fixed Minimal Header (z-40) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-between px-5 py-5 sm:px-10 sm:py-7">
        <button
          type="button"
          data-cursor="pointer"
          onClick={() => onJumpToProgress(0)}
          className="pointer-events-auto flex items-baseline gap-2.5 text-left transition-opacity hover:opacity-80"
        >
          <span className="font-serif text-lg tracking-[0.22em] text-ivory">
            NOCTURNE
          </span>
          <span className="font-mono text-[10px] tracking-[0.22em] text-gold">
            № 04
          </span>
        </button>

        <button
          id="audio-toggle-btn"
          type="button"
          data-cursor="pointer"
          onClick={handleToggleAudio}
          aria-pressed={!muted}
          aria-label={muted ? "Enable ambient sound" : "Mute ambient sound"}
          className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-ivory/15 bg-obsidian/55 px-3.5 py-2 font-mono text-[10px] uppercase tracking-[0.24em] text-ivory/85 backdrop-blur-md transition-colors hover:border-gold/60 hover:text-gold"
        >
          <span className="flex items-end gap-[2px] h-2.5" aria-hidden="true">
            <span
              className={`w-[2px] bg-current transition-all duration-300 ${
                muted ? "h-[3px] opacity-45" : "h-2.5 animate-pulse"
              }`}
            />
            <span
              className={`w-[2px] bg-current transition-all duration-300 ${
                muted ? "h-[3px] opacity-45" : "h-1.5 animate-pulse"
              }`}
            />
            <span
              className={`w-[2px] bg-current transition-all duration-300 ${
                muted ? "h-[3px] opacity-45" : "h-2.5 animate-pulse"
              }`}
            />
          </span>
          <span>{muted ? "Sound Off" : "Sound On"}</span>
        </button>
      </header>

      {/* Vertical Right-Edge Chapter Indicator (z-40) */}
      <nav
        aria-label="Story chapters"
        className="fixed right-3 top-1/2 z-40 hidden -translate-y-1/2 flex-col items-end gap-5 sm:right-7 sm:flex"
      >
        <div className="absolute right-[3px] top-0 h-full w-px bg-ivory/12 overflow-hidden">
          <div
            ref={progressBarRef}
            className="h-full w-full origin-top bg-gold"
            style={{ transform: "scaleY(0.02)" }}
          />
        </div>
        {CHAPTERS.map((ch) => {
          const active = activeChapter === ch.index;
          return (
            <button
              key={ch.label}
              type="button"
              data-cursor="pointer"
              onClick={() => onJumpToProgress(CHAPTER_SCROLL_TARGETS[ch.index])}
              className="group relative flex items-center gap-3 pr-0.5 text-right"
            >
              <span
                className={`font-mono text-[9px] tracking-[0.26em] transition-colors duration-300 ${
                  active
                    ? "text-gold"
                    : "text-ivory/35 group-hover:text-ivory/75"
                }`}
              >
                {ch.label}
              </span>
              <span
                className={`h-[7px] w-[7px] rounded-full border transition-all duration-300 ${
                  active
                    ? "border-gold bg-gold scale-110"
                    : "border-ivory/30 bg-obsidian group-hover:border-ivory/70"
                }`}
              />
            </button>
          );
        })}
      </nav>

      {/* FOREGROUND EDITORIAL OVERLAYS (z-30, pointer-events-none by default) */}
      <div className="pointer-events-none fixed inset-0 z-30">
        {/* 1. HERO METADATA */}
        <div
          ref={heroMetaRef}
          className="absolute inset-x-0 bottom-7 flex flex-col items-center gap-3 px-6 text-center sm:bottom-10"
        >
          <p className="font-mono text-[10px] uppercase tracking-[0.34em] text-ivory/65">
            Extrait de Parfum · 32% · Smoked Hinoki &amp; Aged Ambergris
          </p>
          <div className="flex items-center gap-3 font-mono text-[9px] uppercase tracking-[0.3em] text-gold/85">
            <span className="h-px w-8 bg-gold/50" />
            <span>Scroll to Explore</span>
            <span className="h-px w-8 bg-gold/50" />
          </div>
        </div>

        {/* 2. BRAND STORY (right column on desktop so bottle stays cleanly left) */}
        <section
          ref={storyRef}
          className="pointer-events-none absolute inset-0 flex items-end pb-14 px-6 sm:px-10 lg:items-center lg:justify-end lg:pb-0 lg:pr-24 xl:pr-32"
          style={{ opacity: 0, willChange: "opacity, transform" }}
        >
          <div ref={storyCardRef} className="pointer-events-none w-full max-w-md lg:max-w-[440px]">
            <p className="font-mono text-[10px] uppercase tracking-[0.34em] text-gold">
              01 · Cold Maceration
            </p>
            <h2 className="mt-4 font-serif text-3xl font-light leading-[1.12] tracking-[0.02em] text-ivory sm:text-5xl">
              Aged in darkness for one hundred eighty days.
            </h2>
            <p className="mt-5 text-sm leading-relaxed text-ivory/70 sm:text-[15px]">
              Distilled between Kyoto cedar kilns and Grasse stone cellars,
              NOCTURNE № 04 pairs kiln-charred hinoki heartwood with resinous
              labdanum and rare ambergris. Each small batch rests undisturbed at
              8 °C before hand-pouring into optical Saverglass crystal.
            </p>
            <div className="mt-7 grid grid-cols-3 gap-4 border-t border-ivory/12 pt-5 font-mono">
              <div>
                <div className="text-lg text-ivory">180</div>
                <div className="mt-0.5 text-[9px] uppercase tracking-[0.2em] text-ivory/45">
                  Days Rested
                </div>
              </div>
              <div>
                <div className="text-lg text-ivory">32%</div>
                <div className="mt-0.5 text-[9px] uppercase tracking-[0.2em] text-ivory/45">
                  Pure Extrait
                </div>
              </div>
              <div>
                <div className="text-lg text-ivory">04</div>
                <div className="mt-0.5 text-[9px] uppercase tracking-[0.2em] text-ivory/45">
                  Edition №
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. OLFACTORY PYRAMID (synced to Exploded View 0.40 - 0.68) */}
        <section
          ref={pyramidRef}
          className="pointer-events-none absolute inset-0 flex items-end pb-10 px-6 sm:px-10 lg:items-center lg:justify-start lg:pb-0 lg:pl-14 xl:pl-20"
          style={{ opacity: 0, willChange: "opacity, transform" }}
        >
          <div className="w-full max-w-[330px] space-y-3 sm:space-y-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.34em] text-gold">
              02 · Olfactory Architecture
            </p>
            <div className="space-y-3 rounded-sm border border-ivory/10 bg-obsidian/70 p-4 backdrop-blur-md lg:bg-transparent lg:border-0 lg:p-0 lg:backdrop-blur-none">
              <div
                ref={pyramidTopRef}
                className="border-l border-gold/60 pl-4 transition-opacity duration-300"
              >
                <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.26em] text-ivory/50">
                  <span className="text-gold">{PYRAMID[0].tier}</span>
                  <span>{PYRAMID[0].range}</span>
                </div>
                <div className="mt-1 font-serif text-xl text-ivory sm:text-2xl">
                  {PYRAMID[0].title}
                </div>
                <p className="mt-0.5 font-mono text-[10px] leading-relaxed text-ivory/65">
                  {PYRAMID[0].notes}
                </p>
              </div>

              <div
                ref={pyramidHeartRef}
                className="border-l border-gold/60 pl-4 transition-opacity duration-300"
              >
                <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.26em] text-ivory/50">
                  <span className="text-gold">{PYRAMID[1].tier}</span>
                  <span>{PYRAMID[1].range}</span>
                </div>
                <div className="mt-1 font-serif text-xl text-ivory sm:text-2xl">
                  {PYRAMID[1].title}
                </div>
                <p className="mt-0.5 font-mono text-[10px] leading-relaxed text-ivory/65">
                  {PYRAMID[1].notes}
                </p>
              </div>

              <div
                ref={pyramidBaseRef}
                className="border-l border-gold/60 pl-4 transition-opacity duration-300"
              >
                <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.26em] text-ivory/50">
                  <span className="text-gold">{PYRAMID[2].tier}</span>
                  <span>{PYRAMID[2].range}</span>
                </div>
                <div className="mt-1 font-serif text-xl text-ivory sm:text-2xl">
                  {PYRAMID[2].title}
                </div>
                <p className="mt-0.5 font-mono text-[10px] leading-relaxed text-ivory/65">
                  {PYRAMID[2].notes}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 4. BENEFITS (3 dark glassmorphism cards placed cleanly beside bottle on desktop) */}
        <section
          ref={benefitsRef}
          className="pointer-events-none absolute inset-0 flex items-end pb-10 px-5 sm:px-10 lg:items-center lg:justify-end lg:pb-0 lg:pr-24 xl:pr-28"
          style={{ opacity: 0, willChange: "opacity, transform" }}
        >
          <div ref={benefitsCardRef} className="pointer-events-none w-full max-w-2xl lg:max-w-[430px] space-y-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.34em] text-gold mb-2 lg:mb-4">
              03 · Material Craft
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-1 lg:gap-3.5">
              {BENEFITS.map((b) => (
                <article
                  key={b.code}
                  className="glass-card rounded-sm p-4 sm:p-5 transition-colors hover:border-gold/35"
                >
                  <div className="flex items-baseline justify-between font-mono">
                    <span className="text-[10px] tracking-[0.26em] text-gold">
                      {b.code}
                    </span>
                    <span className="text-xs tracking-[0.14em] text-ivory/55">
                      {b.value}
                    </span>
                  </div>
                  <h3 className="mt-2 font-serif text-xl font-normal text-ivory sm:text-2xl">
                    {b.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-ivory/65">
                    {b.desc}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 5. FINALE & INTERACTIVE CONFIGURATOR (0.84 - 1.00) */}
        <section
          ref={finaleRef}
          className="pointer-events-none absolute inset-0 flex items-end justify-center pb-4 px-4 sm:px-8 lg:items-center lg:justify-end lg:pb-0 lg:pr-20 xl:pr-28"
          style={{ opacity: 0, willChange: "opacity, transform" }}
        >
          {/* Left drag hint zone marker on desktop when Finale is interactive */}
          {isFinale && (
            <div className="pointer-events-none fixed left-8 bottom-8 hidden items-center gap-3 font-mono text-[9px] uppercase tracking-[0.28em] text-ivory/55 lg:flex">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-gold/80" />
              <span>Drag bottle to inspect 360° · Scroll up to rewind</span>
            </div>
          )}

          <div
            ref={finaleCardRef}
            className="pointer-events-none glass-card w-full max-w-[420px] rounded-sm p-4 sm:p-6"
          >
            <div className="flex items-start justify-between gap-4 border-b border-ivory/10 pb-4">
              <div>
                <p className="font-mono text-[9px] uppercase tracking-[0.3em] text-gold">
                  Maison Nocturne · Bespoke Flacon
                </p>
                <h2 className="mt-1 font-serif text-2xl font-light tracking-[0.06em] text-ivory sm:text-3xl">
                  NOCTURNE № 04
                </h2>
              </div>
              <div className="text-right font-mono">
                <div className="text-xl text-ivory tabular-nums">
                  ${VOLUME_PRICE[volume]}
                </div>
                <div className="text-[9px] uppercase tracking-[0.2em] text-ivory/45">
                  Extrait 32%
                </div>
              </div>
            </div>

            {/* Volume Switch: 50 ml / 100 ml */}
            <div className="mt-4">
              <label className="font-mono text-[9px] uppercase tracking-[0.28em] text-ivory/50">
                Volume
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {([50, 100] as BottleVolume[]).map((v) => {
                  const active = volume === v;
                  return (
                    <button
                      key={v}
                      id={`volume-${v}-btn`}
                      type="button"
                      data-cursor="pointer"
                      onClick={() => setVolume(v)}
                      className={`rounded-sm border px-3 py-2.5 font-mono text-[11px] tracking-[0.18em] transition-all ${
                        active
                          ? "border-gold bg-gold/15 text-ivory"
                          : "border-ivory/12 bg-obsidian/40 text-ivory/55 hover:border-ivory/35 hover:text-ivory"
                      }`}
                    >
                      {v} ML — ${VOLUME_PRICE[v]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Glass Engraving Input */}
            <div className="mt-4">
              <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.28em] text-ivory/50">
                <label htmlFor="engraving-input">Live Engraving</label>
                <span className="text-ivory/35 tabular-nums">
                  {engraving.length} / 6
                </span>
              </div>
              <input
                id="engraving-input"
                type="text"
                maxLength={6}
                value={engraving}
                onChange={(e) => setEngraving(e.target.value)}
                placeholder="MONOGRAM"
                autoComplete="off"
                spellCheck={false}
                className="mt-2 w-full rounded-sm border border-ivory/15 bg-obsidian/65 px-3.5 py-2.5 font-mono text-xs uppercase tracking-[0.3em] text-ivory placeholder:text-ivory/25 focus:border-gold focus:outline-none"
              />
            </div>

            {/* Remove Cap & Spray + Replace Cap */}
            <div className="mt-4 flex gap-2">
              <button
                id="spray-btn"
                type="button"
                data-cursor="spray"
                onClick={handleSpray}
                className="flex-1 rounded-sm border border-gold/55 bg-gold/12 px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.24em] text-gold transition-all hover:bg-gold/22 hover:text-ivory active:scale-[0.99]"
              >
                {capRemoved ? "Spray Atomizer" : "Remove Cap & Spray"}
              </button>
              {capRemoved && (
                <button
                  id="replace-cap-btn"
                  type="button"
                  data-cursor="pointer"
                  onClick={handleReplaceCap}
                  className="rounded-sm border border-ivory/20 bg-obsidian/55 px-3.5 py-2.5 font-mono text-[10px] uppercase tracking-[0.18em] text-ivory/75 transition-colors hover:border-ivory/45 hover:text-ivory"
                >
                  Cap On
                </button>
              )}
            </div>

            {/* Boutique Checkout CTAs */}
            <div className="mt-5 flex flex-col gap-2 border-t border-ivory/10 pt-4">
              <button
                id="acquire-btn"
                type="button"
                data-cursor="pointer"
                onClick={() =>
                  handleCheckout(
                    `Reserved ${volume} ml Flacon${engraving ? ` ("${engraving}")` : ""}`
                  )
                }
                className="w-full rounded-sm bg-ivory px-4 py-3 font-mono text-[10px] font-medium uppercase tracking-[0.26em] text-obsidian transition-colors hover:bg-gold"
              >
                Acquire Flacon — ${VOLUME_PRICE[volume]}
              </button>
              <button
                id="sample-set-btn"
                type="button"
                data-cursor="pointer"
                onClick={() =>
                  handleCheckout("Discovery Sample Set (3 × 2 ml) added")
                }
                className="w-full rounded-sm border border-ivory/15 px-4 py-2.5 font-mono text-[9px] uppercase tracking-[0.24em] text-ivory/75 transition-colors hover:border-gold/50 hover:text-gold"
              >
                Discovery Sample Set · 3 × 2 ml — $38
              </button>
            </div>

            {bagNotice && (
              <p
                role="status"
                className="mt-3 text-center font-mono text-[10px] tracking-[0.16em] text-gold"
              >
                ✓ {bagNotice}
              </p>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
