# NOCTURNE №04 — Technical & Creative Specification

> Single source of truth for the interactive 3D luxury perfume web experience **NOCTURNE №04** (Extrait de Parfum).

## 1. Brand Identity & Aesthetic Direction
- **Product**: NOCTURNE №04 — Extrait de Parfum (32% concentration)
- **House**: Maison Nocturne
- **Editorial Pillars**: `32% Extrait` · `180 Days Maceration` · `Saverglass Crystal`
- **Signature Accord**: Smoked Japanese Hinoki, Sicilian Bergamot, Aged Ambergris
- **Mood**: Dark architectural gallery, tactile optical glass refraction, warm backlit amber core, restrained monospace instrumentation, editorial serif drama.

## 2. Design Tokens
### Color Palette
| Token | Hex | Role |
|---|---|---|
| Obsidian | `#0A0A0C` | Primary background |
| Deep Umber | `#141210` | Surface / card tint |
| Burnished Gold | `#D4A373` | Primary metallic accent, hairlines, active state |
| Warm Ivory | `#F4F1EA` | Primary editorial text |
| Amber Liquid | `#B86B2B` | Liquid core attenuation & caustic tint |
| Warm Rim | `#FFE4C4` | Backlight rim lightformer |

### Typography (via `next/font/google`)
- **Display / Editorial Serif**: `Cormorant Garamond` (300, 400, 500, 600, normal & italic) — `--font-cormorant`
- **Body / UI Sans**: `Inter` (300, 400, 500) — `--font-inter`
- **Technical / Readout Mono**: `JetBrains Mono` (300, 400, 500) — `--font-jetbrains`

## 3. Dependency Stack (React 19 + R3F v9)
- `next@16.5.3`, `react@19.3.1`, `react-dom@19.3.1`
- `three@0.187.0`, `@types/three@0.187.0`
- `@react-three/fiber@9.8.2`
- `@react-three/drei@10.7.9`
- `@react-three/postprocessing@3.2.2`, `postprocessing@6.39.6`
- `gsap@3.15.1`, `lenis@1.3.32`
- `tailwindcss@4.3.5`, `@tailwindcss/postcss@4.3.5`

## 4. Architecture & Iteration Milestones
### Step 1 — Foundation & Dependency Check
- Verify compatible React 19 + R3F v9 + postprocessing versions with zero peer conflicts.
- Configure fonts & dark luxury tokens in `src/app/layout.tsx` and `src/app/globals.css`.
- Create mutable `src/lib/scrollStore.ts` (zero `useState` updates inside `useFrame`).
- Mount R3F `<Canvas>` inside `"use client"` via `dynamic(..., { ssr: false })` synced with Lenis + GSAP `ScrollTrigger` over a `520vh` scrollable container.

### Step 2 — Procedural 3D Bottle, PBR Materials & Studio Lighting
- `src/components/canvas/PerfumeBottle.tsx`: beveled rectangular monolith glass body (`RoundedBoxGeometry`) with heavy ~18% thick base, molded shoulder neck, `MeshTransmissionMaterial` (`ior: 1.52`, `thickness: 1.4`, `chromaticAberration: 0.035`, `roughness: 0.04`, `transmission: 1`), inner amber liquid custom GLSL shader with meniscus tilting with `scrollStore.velocity`, capillary dip tube, recessed cotton-paper label (`CanvasTexture` albedo + bump, debossed `"NOCTURNE № 04"`), dynamic live engraving `CanvasTexture` (up to 6 chars), machined atomizer assembly, anisotropic brushed blackened brass cylindrical cap (`LatheGeometry`).
- `src/components/canvas/Scene.tsx`: procedural `<Environment resolution={256} frames={1}>` with `<Lightformer>` softboxes (`#FFE4C4` intensity 6 rim behind bottle + cool/warm side strips + top fill), basalt podium + `<ContactShadows>`, amber caustic shader plane, `<EffectComposer>` (`Bloom` with `mipmapBlur`, `luminanceThreshold={1.1}`), `<PerformanceMonitor>` adaptive quality degradation below 40 FPS, alpha transparency preserved for behind-canvas hero wordmark.

### Step 3 — Scroll Choreography, Exploded View & Olfactory Particles
- `src/components/canvas/OlfactoryParticles.tsx`: ambient gold motes, curl-noise smoke puffs, 3D floating ingredient clusters (Top crystal shards, Heart charred hinoki blocks, Base amber resin droplets), and atomized mist cone burst (`400` desktop / `80` mobile). Respect `prefers-reduced-motion`.
- 5-Phase damped choreography strictly inside `useFrame`:
  - `0.00–0.18` Hero: centered low-angle + desktop damped mouse parallax (`±6° Y`, `±3° X`).
  - `0.18–0.40` Brand Story: camera arcs right; bottle sits left on desktop.
  - `0.40–0.68` Exploded View: 3/4 isometric; cap lifts, atomizer separates, liquid glows brighter, ingredient clusters expand.
  - `0.68–0.84` Reassemble: monolith reassembles smoothly.
  - `0.84–1.00` Finale: angled showcase + interactive damped `OrbitControls` (polar clamped above floor, zoom/pan off so scrolling up still works).
- Preloader gate smoothly opens `fov: 55 → 38` after scene ready.

### Step 4 — Editorial UI, Preloader, Configurator & Custom Cursor
- Minimal Preloader (`1px` progress bar + monospace `000 — 100` counter).
- Giant serif `"NOCTURNE"` wordmark layered visually *behind* the transparent glass `<Canvas>`.
- Editorial Brand Story, monospace Olfactory Pyramid (`TOP` / `HEART` / `BASE`), 3 glassmorphism Benefits cards (`32% Extrait`, `180 Days Maceration`, `Saverglass Crystal`).
- Finale Configurator: `50 ml` (`$240`) / `100 ml` (`$360`) smooth morph, `"Remove Cap & Spray"` button triggering cap lift + mist cone burst, `"Replace Cap"`, live engraving input (max 6 chars), Boutique CTAs (`Acquire Flacon`, `Discovery Sample Set 3×2 ml`).
- Vertical right-edge progress indicator (`TOP` / `HEART` / `BASE` / `BOTTLE`), custom cursor (`6px` dot + `36px` ring morphing to `DRAG` / `SPRAY`, hidden on touch).

### Step 5 — Web Audio API, Responsive Polish & Final Audit
- `src/lib/audio.ts`: zero external audio files; lazy `AudioContext` on user gesture; muted by default; low-pass filtered ambient drone, magnetic cap metallic click, filtered pink-noise spray burst.
- Responsive framing verified at `390×844` (mobile), `768×1024` (tablet), `1440×900` (desktop).
- Clean `.dispose()` teardown, zero unused imports, zero warnings, passing `npx tsc --noEmit` and `npm run build`.
