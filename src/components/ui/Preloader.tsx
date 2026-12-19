"use client";

import { useEffect, useRef, useState } from "react";
import { scrollStore, setPreloaderDone, subscribeUI } from "@/lib/scrollStore";

export default function Preloader() {
  const [hidden, setHidden] = useState(false);
  const [fading, setFading] = useState(false);
  const counterRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let progress = 0;
    let sceneReady = scrollStore.sceneReady;
    let rafId = 0;
    let fadeTimeout: number | undefined;
    let hideTimeout: number | undefined;
    let released = false;

    const unsubscribe = subscribeUI(() => {
      sceneReady = scrollStore.sceneReady;
    });

    const release = () => {
      if (released) return;
      released = true;
      setFading(true);
      setPreloaderDone();
      hideTimeout = window.setTimeout(() => {
        setHidden(true);
      }, 650);
    };

    const tick = () => {
      const cap = sceneReady ? 100 : 88;
      const speed = sceneReady ? 0.22 : 0.08;
      progress += (cap - progress) * speed;
      if (sceneReady && progress > 99.1) {
        progress = 100;
      }

      const display = Math.round(progress);
      if (counterRef.current) {
        counterRef.current.textContent = String(display).padStart(3, "0");
      }
      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${Math.max(0.01, progress / 100)})`;
      }

      if (progress >= 100) {
        fadeTimeout = window.setTimeout(release, 180);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    // Safety fallback so a slow WebGL init never traps the user
    const safetyTimer = window.setTimeout(() => {
      sceneReady = true;
    }, 4500);

    rafId = window.requestAnimationFrame(tick);

    return () => {
      unsubscribe();
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(safetyTimer);
      if (fadeTimeout) window.clearTimeout(fadeTimeout);
      if (hideTimeout) window.clearTimeout(hideTimeout);
    };
  }, []);

  if (hidden) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-obsidian transition-opacity duration-700 ease-out ${
        fading ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
      aria-label="Loading NOCTURNE № 04"
    >
      <div className="flex flex-col items-center gap-6 px-6">
        <p className="font-mono text-[10px] tracking-[0.42em] uppercase text-ivory/50">
          Maison Nocturne
        </p>

        <div className="w-56 sm:w-72">
          <div className="relative h-px w-full bg-ivory/15 overflow-hidden">
            <div
              ref={barRef}
              className="h-full w-full origin-left bg-gold transition-transform duration-75"
              style={{ transform: "scaleX(0.01)" }}
            />
          </div>
          <div className="mt-3 flex items-center justify-between font-mono text-[11px] tracking-[0.26em] text-ivory/75 tabular-nums">
            <span>
              <span ref={counterRef}>000</span>
              <span className="text-ivory/30"> — 100</span>
            </span>
            <span className="text-gold/80">№ 04</span>
          </div>
        </div>
      </div>
    </div>
  );
}
