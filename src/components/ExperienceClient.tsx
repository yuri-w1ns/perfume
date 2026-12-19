"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  scrollStore,
  subscribeUI,
  updateDiscreteScrollFlags,
} from "@/lib/scrollStore";
import Preloader from "@/components/ui/Preloader";
import CustomCursor from "@/components/ui/CustomCursor";
import Overlay from "@/components/ui/Overlay";

gsap.registerPlugin(ScrollTrigger);

const Scene = dynamic(() => import("@/components/canvas/Scene"), {
  ssr: false,
});

export default function ExperienceClient() {
  const spacerRef = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const [isFinale, setIsFinale] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const touchQuery = window.matchMedia("(pointer: coarse)");
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const syncEnv = () => {
      scrollStore.isTouchDevice =
        touchQuery.matches || navigator.maxTouchPoints > 0;
      scrollStore.isMobileViewport = window.innerWidth < 768;
      scrollStore.reducedMotion = motionQuery.matches;
    };
    syncEnv();

    touchQuery.addEventListener("change", syncEnv);
    motionQuery.addEventListener("change", syncEnv);
    window.addEventListener("resize", syncEnv, { passive: true });

    const lenis = new Lenis({
      duration: 0.95,
      wheelMultiplier: 0.95,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: !scrollStore.reducedMotion,
      touchMultiplier: 1.35,
    });
    lenisRef.current = lenis;

    const syncScrollProgress = (progress: number) => {
      const p = Math.max(0, Math.min(1, progress));
      scrollStore.progress = p;
      updateDiscreteScrollFlags(p);
    };

    lenis.on("scroll", (e: Lenis) => {
      scrollStore.velocity = Math.max(-40, Math.min(40, e.velocity));
      syncScrollProgress(e.progress);
      ScrollTrigger.update();
    });

    const tickerCb = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tickerCb);
    gsap.ticker.lagSmoothing(0);

    const trigger = ScrollTrigger.create({
      trigger: spacerRef.current,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
    });

    syncScrollProgress(lenis.progress);

    const handlePointerMove = (e: PointerEvent) => {
      if (scrollStore.isTouchDevice) return;
      scrollStore.pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      scrollStore.pointerY = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", handlePointerMove, { passive: true });

    const unsubscribeUI = subscribeUI(() => {
      setIsFinale(scrollStore.isFinaleInteractive);
      setMenuOpen(scrollStore.menuOpen);
      if (lenisRef.current) {
        if (scrollStore.menuOpen) {
          lenisRef.current.stop();
        } else {
          lenisRef.current.start();
        }
      }
    });

    return () => {
      unsubscribeUI();
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("resize", syncEnv);
      touchQuery.removeEventListener("change", syncEnv);
      motionQuery.removeEventListener("change", syncEnv);
      trigger.kill();
      gsap.ticker.remove(tickerCb);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  const handleJumpToProgress = useCallback((targetProgress: number) => {
    const spacer = spacerRef.current;
    if (!spacer) return;
    const clamped = Math.max(0, Math.min(1, targetProgress));
    const maxScroll = Math.max(0, spacer.scrollHeight - window.innerHeight);
    const targetY = maxScroll * clamped;
    const isLongRewind = clamped === 0 && scrollStore.progress > 0.75;
    if (lenisRef.current) {
      lenisRef.current.start();
      lenisRef.current.scrollTo(targetY, {
        duration: scrollStore.reducedMotion ? 0 : isLongRewind ? 1.8 : 1.15,
      });
    } else {
      window.scrollTo({ top: targetY, behavior: "smooth" });
    }
  }, []);

  return (
    <main className="relative min-h-screen w-full bg-obsidian text-ivory">
      {/* Studio atmospheric backdrop behind wordmark */}
      <div className="studio-backdrop fixed inset-0 z-0 pointer-events-none" />

      {/* Subtle CSS vignette preserving WebGL canvas alpha transparency */}
      <div className="studio-vignette fixed inset-0 z-[5] pointer-events-none" />

      {/* Ultra-fine editorial film grain */}
      <div className="film-grain fixed inset-0 z-[6] pointer-events-none" />

      {/* Transparent WebGL R3F Canvas layered in front of giant Hero wordmark (z-10) */}
      <div
        className={`fixed inset-0 z-20 ${
          isFinale && !menuOpen ? "pointer-events-auto" : "pointer-events-none"
        }`}
        data-cursor="drag"
      >
        <Scene />
      </div>

      {/* 8-Act Editorial UI, Header, HUD, Configurator, Eclipse Footer & Index Drawer */}
      <Overlay onJumpToProgress={handleJumpToProgress} />

      {/* Minimal Preloader gate */}
      <Preloader />

      {/* Custom Cursor (desktop fine-pointer only) */}
      <CustomCursor />

      {/* 860vh scroll choreography track for cinematic 8-act pacing */}
      <div ref={spacerRef} className="relative z-0 h-[860vh] w-full pointer-events-none" />
    </main>
  );
}
