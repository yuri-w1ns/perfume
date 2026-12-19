"use client";

import { useEffect, useRef } from "react";
import { scrollStore } from "@/lib/scrollStore";

export default function CustomCursor() {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const isFinePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!isFinePointer || reduced) return;

    document.body.classList.add("has-custom-cursor");

    let targetX = -100;
    let targetY = -100;
    let ringX = -100;
    let ringY = -100;
    let activeLabel = "";
    let visible = false;
    let rafId = 0;

    const handleMove = (e: PointerEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      visible = true;

      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-cursor]");
      const cursorType = el?.dataset.cursor || "";

      if (cursorType === "spray") {
        activeLabel = "SPRAY";
      } else if (cursorType === "drag" && scrollStore.isFinaleInteractive) {
        activeLabel = "DRAG";
      } else if (cursorType === "pointer") {
        activeLabel = "•";
      } else {
        activeLabel = "";
      }
    };

    const handleLeave = () => {
      visible = false;
    };

    let lastTime = performance.now();
    let prevLabel = "__init__";
    let prevVisible = false;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const alpha = 1 - Math.exp(-16 * dt);

      ringX += (targetX - ringX) * alpha;
      ringY += (targetY - ringY) * alpha;

      // Clear DRAG immediately upon scrolling out of Finale even without pointer movement
      const effectiveLabel =
        activeLabel === "DRAG" && !scrollStore.isFinaleInteractive
          ? ""
          : activeLabel;

      const isLabeled = effectiveLabel === "DRAG" || effectiveLabel === "SPRAY";
      const labelChanged = effectiveLabel !== prevLabel;
      const visChanged = visible !== prevVisible;

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${targetX - 3}px, ${targetY - 3}px, 0)`;
        if (labelChanged || visChanged) {
          dotRef.current.style.opacity = visible ? (isLabeled ? "0" : "1") : "0";
        }
      }

      if (ringRef.current) {
        const scale = isLabeled ? 1.55 : effectiveLabel === "•" ? 1.2 : 1;
        ringRef.current.style.transform = `translate3d(${ringX - 18}px, ${ringY - 18}px, 0) scale(${scale})`;
        if (labelChanged || visChanged) {
          ringRef.current.style.opacity = visible ? "1" : "0";
          ringRef.current.style.borderColor = isLabeled
            ? "rgba(212, 163, 115, 0.85)"
            : "rgba(244, 241, 234, 0.35)";
          ringRef.current.style.backgroundColor = isLabeled
            ? "rgba(10, 10, 12, 0.72)"
            : "transparent";
        }
      }

      if (labelRef.current && labelChanged) {
        labelRef.current.textContent = isLabeled ? effectiveLabel : "";
        labelRef.current.style.opacity = isLabeled ? "1" : "0";
      }

      prevLabel = effectiveLabel;
      prevVisible = visible;
      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    document.addEventListener("pointerleave", handleLeave);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      document.body.classList.remove("has-custom-cursor");
      window.removeEventListener("pointermove", handleMove);
      document.removeEventListener("pointerleave", handleLeave);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <>
      <div
        ref={dotRef}
        className="pointer-events-none fixed left-0 top-0 z-[70] h-[6px] w-[6px] rounded-full bg-gold opacity-0 transition-opacity duration-200 hidden md:block"
      />
      <div
        ref={ringRef}
        className="pointer-events-none fixed left-0 top-0 z-[69] flex h-[36px] w-[36px] items-center justify-center rounded-full border border-ivory/35 opacity-0 transition-[opacity,border-color,background-color] duration-200 hidden md:flex"
      >
        <span
          ref={labelRef}
          className="font-mono text-[7px] font-medium tracking-[0.2em] text-ivory opacity-0"
        />
      </div>
    </>
  );
}
