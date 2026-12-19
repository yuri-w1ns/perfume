"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ContactShadows,
  Environment,
  Lightformer,
  OrbitControls,
  PerformanceMonitor,
} from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import {
  EDITION_PALETTES,
  scrollStore,
  setSceneReady,
  subscribeUI,
} from "@/lib/scrollStore";
import PerfumeBottle, { type PerfumeBottleHandle } from "./PerfumeBottle";
import OlfactoryParticles from "./OlfactoryParticles";

const CAUSTIC_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CAUSTIC_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float dist = length(p);
    if (dist > 1.0) discard;

    // Soft animated projected amber caustic interference pattern
    float a = sin(p.x * 9.0 + uTime * 0.7) * cos(p.y * 11.0 - uTime * 0.55);
    float b = sin((p.x + p.y) * 7.5 - uTime * 0.45);
    float c = cos(length(p * vec2(1.1, 1.5)) * 12.0 - uTime * 0.9);
    float pattern = pow(clamp(0.5 + 0.25 * a + 0.2 * b + 0.15 * c, 0.0, 1.0), 3.0);

    // Elliptical focus under rectangular glass base
    float focus = exp(-dot(p * vec2(1.15, 1.65), p * vec2(1.15, 1.65)) * 3.1);
    float ring = exp(-pow(abs(dist - 0.42) * 5.0, 2.0)) * 0.35;

    float alpha = (focus * (0.28 + pattern * 0.58) + ring * pattern) * (1.0 - dist) * uIntensity;
    gl_FragColor = vec4(uColor * (1.1 + pattern * 0.6), clamp(alpha, 0.0, 0.72));
  }
`;

function smoothRange(x: number, edge0: number, edge1: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

interface ScalarKeyframe {
  p: number;
  fov: number;
  roll: number;
  offsetX: number;
  backIntensity: number;
}

const DESKTOP_SCALARS: ScalarKeyframe[] = [
  { p: 0.0, fov: 38, roll: 0.0, offsetX: 0.0, backIntensity: 16 },
  { p: 0.16, fov: 37, roll: 0.018, offsetX: -0.95, backIntensity: 17 },
  { p: 0.28, fov: 32, roll: -0.045, offsetX: -0.35, backIntensity: 14 },
  { p: 0.40, fov: 36, roll: 0.012, offsetX: 0.0, backIntensity: 17 },
  { p: 0.54, fov: 40, roll: 0.02, offsetX: 0.85, backIntensity: 17 },
  { p: 0.68, fov: 38, roll: -0.018, offsetX: -0.75, backIntensity: 21 },
  { p: 0.82, fov: 38, roll: 0.0, offsetX: -1.05, backIntensity: 16 },
  { p: 1.0, fov: 36, roll: 0.0, offsetX: 0.0, backIntensity: 15 },
];

const COMPACT_SCALARS: ScalarKeyframe[] = [
  { p: 0.0, fov: 38, roll: 0.0, offsetX: 0.0, backIntensity: 16 },
  { p: 0.16, fov: 37, roll: 0.015, offsetX: 0.0, backIntensity: 17 },
  { p: 0.28, fov: 33, roll: -0.035, offsetX: 0.0, backIntensity: 14 },
  { p: 0.40, fov: 36, roll: 0.01, offsetX: 0.0, backIntensity: 17 },
  { p: 0.54, fov: 40, roll: 0.018, offsetX: 0.0, backIntensity: 17 },
  { p: 0.68, fov: 38, roll: -0.015, offsetX: 0.0, backIntensity: 21 },
  { p: 0.82, fov: 38, roll: 0.0, offsetX: 0.0, backIntensity: 16 },
  { p: 1.0, fov: 36, roll: 0.0, offsetX: 0.0, backIntensity: 15 },
];

interface SampledScalars {
  fov: number;
  roll: number;
  offsetX: number;
  backIntensity: number;
}

function sampleScalars(
  keys: ScalarKeyframe[],
  p: number,
  out: SampledScalars
): void {
  if (p <= keys[0].p) {
    out.fov = keys[0].fov;
    out.roll = keys[0].roll;
    out.offsetX = keys[0].offsetX;
    out.backIntensity = keys[0].backIntensity;
    return;
  }
  const last = keys[keys.length - 1];
  if (p >= last.p) {
    out.fov = last.fov;
    out.roll = last.roll;
    out.offsetX = last.offsetX;
    out.backIntensity = last.backIntensity;
    return;
  }
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (p >= a.p && p <= b.p) {
      const raw = (p - a.p) / Math.max(b.p - a.p, 0.0001);
      const t = raw * raw * (3 - 2 * raw);
      out.fov = THREE.MathUtils.lerp(a.fov, b.fov, t);
      out.roll = THREE.MathUtils.lerp(a.roll, b.roll, t);
      out.offsetX = THREE.MathUtils.lerp(a.offsetX, b.offsetX, t);
      out.backIntensity = THREE.MathUtils.lerp(a.backIntensity, b.backIntensity, t);
      return;
    }
  }
}

/**
 * Maps real scroll progress (0..1) through the 8 uneven act stops
 * onto a uniform CatmullRomCurve3 parameter u (0..1).
 */
const STOP_P = [0.0, 0.16, 0.28, 0.40, 0.54, 0.68, 0.82, 1.0];
function progressToCurveU(p: number): number {
  const clamped = Math.max(0, Math.min(1, p));
  const segCount = STOP_P.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = STOP_P[i];
    const b = STOP_P[i + 1];
    if (clamped >= a && clamped <= b) {
      const local = (clamped - a) / Math.max(b - a, 0.0001);
      return (i + local) / segCount;
    }
  }
  return 1;
}

function BasaltPodium() {
  const causticMat = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: CAUSTIC_VERT,
      fragmentShader: CAUSTIC_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.75 },
        uColor: { value: new THREE.Color("#C97A34") },
      },
    });
  }, []);

  const targetCaustic = useMemo(() => new THREE.Color("#C97A34"), []);

  useEffect(() => {
    return () => {
      causticMat.dispose();
    };
  }, [causticMat]);

  useFrame((state, delta) => {
    const d = Math.min(delta, 0.05);
    if (!scrollStore.reducedMotion) {
      causticMat.uniforms.uTime.value = state.clock.elapsedTime;
    }
    const p = scrollStore.progress;
    // Stronger caustic shimmer during Bird's-Eye (Act IV), Exploded (Act V) & Silhouette (Act VI)
    const crownBoost =
      smoothRange(p, 0.34, 0.42) * (1 - smoothRange(p, 0.65, 0.75));
    const eclipseDim = smoothRange(p, 0.87, 0.96);
    causticMat.uniforms.uIntensity.value =
      0.62 + crownBoost * 0.45 - eclipseDim * 0.16;

    // Live edition caustic color morph in Act VIII Eclipse
    targetCaustic.set(EDITION_PALETTES[scrollStore.previewEdition].caustic);
    (causticMat.uniforms.uColor.value as THREE.Color).lerp(
      targetCaustic,
      1 - Math.exp(-4.5 * d)
    );
  });

  return (
    <group position={[0, -1.24, 0]}>
      {/* Dark honed basalt plinth top */}
      <mesh position={[0, -0.09, 0]}>
        <cylinderGeometry args={[2.15, 2.38, 0.16, 64]} />
        <meshStandardMaterial
          color="#12100E"
          roughness={0.82}
          metalness={0.18}
        />
      </mesh>
      {/* Hairline brass bezel inlay on plinth */}
      <mesh position={[0, -0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.12, 2.14, 72]} />
        <meshBasicMaterial
          color="#D4A373"
          transparent
          opacity={0.22}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Projected amber caustic shader plane */}
      <mesh
        position={[0, 0.006, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={causticMat}
      >
        <planeGeometry args={[3.4, 2.6]} />
      </mesh>

      <ContactShadows
        position={[0, 0.002, 0]}
        opacity={0.72}
        scale={7.2}
        blur={2.4}
        far={3.5}
        frames={1}
        resolution={256}
        color="#040302"
      />
    </group>
  );
}

interface SceneRigProps {
  isMobile: boolean;
}

function SceneRig({ isMobile }: SceneRigProps) {
  const bottleRef = useRef<PerfumeBottleHandle | null>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const podiumGroupRef = useRef<THREE.Group>(null);
  const backLightRef = useRef<THREE.PointLight>(null);
  const { camera, size } = useThree();

  const readyMarkedRef = useRef(false);
  const prevFinaleRef = useRef(false);
  const userOrbitingRef = useRef(false);

  // Memoized dual CatmullRomCurve3 splines (zero allocations inside useFrame)
  const curves = useMemo(() => {
    const desktopPos = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0.0, -0.45, 6.2),   // Act I: Monolith Hero (low angle)
        new THREE.Vector3(5.85, 0.16, 1.85),  // Act II: 85° Side Rim Profile (clear headroom)
        new THREE.Vector3(2.05, 0.22, 4.15),  // Act III: 70mm Macro Dive (crisp, fast fill)
        new THREE.Vector3(0.65, 5.4, 2.95),   // Act IV: Architectural Bird's-Eye
        new THREE.Vector3(3.45, 1.85, 6.75),  // Act V: Orbital Exploded View
        new THREE.Vector3(-2.35, 0.28, -7.25),// Act VI: 165° Backlit Silhouette (full cap headroom)
        new THREE.Vector3(-0.45, 0.34, 6.65), // Act VII: Atelier Configurator 360°
        new THREE.Vector3(0.0, 0.42, 8.6),    // Act VIII: The Eclipse Footer
      ],
      false,
      "catmullrom",
      0.45
    );
    const desktopLook = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0.0, 0.14, 0.0),
        new THREE.Vector3(0.0, 0.16, -0.2),
        new THREE.Vector3(0.05, 0.08, 0.22),
        new THREE.Vector3(0.0, -0.68, 0.0),
        new THREE.Vector3(0.0, 0.58, 0.0),
        new THREE.Vector3(-0.25, 0.22, 0.0),
        new THREE.Vector3(-1.05, 0.18, 0.0),
        new THREE.Vector3(0.0, -0.28, 0.0),
      ],
      false,
      "catmullrom",
      0.45
    );

    const compactPos = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0.0, -0.45, 6.2),
        new THREE.Vector3(4.9, 0.16, 2.6),
        new THREE.Vector3(1.55, 0.18, 4.6),
        new THREE.Vector3(0.55, 5.4, 3.05),
        new THREE.Vector3(2.7, 1.75, 7.6),
        new THREE.Vector3(-1.65, 0.25, -7.5),
        new THREE.Vector3(0.0, -0.05, 8.2),
        new THREE.Vector3(0.0, 0.25, 9.5),
      ],
      false,
      "catmullrom",
      0.45
    );
    const compactLook = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0.0, 0.14, 0.0),
        new THREE.Vector3(0.0, 0.16, -0.15),
        new THREE.Vector3(0.0, 0.08, 0.18),
        new THREE.Vector3(0.0, -0.68, 0.0),
        new THREE.Vector3(0.0, 0.58, 0.0),
        new THREE.Vector3(0.0, 0.2, 0.0),
        new THREE.Vector3(0.0, -0.78, 0.0),
        new THREE.Vector3(0.0, -0.34, 0.0),
      ],
      false,
      "catmullrom",
      0.45
    );

    return { desktopPos, desktopLook, compactPos, compactLook };
  }, []);

  // Pre-allocated scratch vectors/colors for zero GC inside useFrame
  const targetCamPos = useMemo(() => new THREE.Vector3(0, -0.45, 6.2), []);
  const targetLookAt = useMemo(() => new THREE.Vector3(0, 0.14, 0), []);
  const currentLookAt = useMemo(() => new THREE.Vector3(0, 0.14, 0), []);
  const targetLightColor = useMemo(() => new THREE.Color("#FFD7A8"), []);
  const sampledScalarsRef = useRef<SampledScalars>({
    fov: 38,
    roll: 0,
    offsetX: 0,
    backIntensity: 16,
  });

  const animRef = useRef({
    capLift: 0,
    atomizerLift: 0,
    bottleRotX: 0,
    bottleRotY: 0,
    eclipseYaw: 0,
    liquidGlow: 1,
    fov: 55,
    roll: 0,
    rootOffsetX: 0,
    rootOffsetY: 0,
  });

  useFrame((state, delta) => {
    const d = Math.min(delta, 0.05);

    // @react-three/postprocessing EffectComposer sets gl.autoClear = false via autoClearGuard,
    // which prevents drei's MeshTransmissionMaterial from clearing its internal fboMain
    // color & depth buffers between frames (causing blowout/stale refraction).
    state.gl.autoClear = true;
    state.gl.setClearColor(0x000000, 0);

    if (!readyMarkedRef.current) {
      readyMarkedRef.current = true;
      setSceneReady();
    }

    const p = scrollStore.progress;
    const aspect = size.width / Math.max(size.height, 1);
    const isNarrow = aspect < 0.85;
    const isTablet = size.width >= 768 && size.width < 1100;
    const desktopShift = !isNarrow && !isTablet;

    // Responsive distance multiplier so narrow screens never clip horizontally
    const responsiveZFactor =
      aspect < 0.6
        ? 1.52
        : aspect < 0.85
          ? 1.32
          : aspect < 1.25
            ? 1.15
            : 1.0;

    // Sample splines & scalars along unified 8-act progress curve
    // Use getPoint(u) so knot indices 0..7 map 1:1 to STOP_P stops (never cutting inside the bottle)
    const u = progressToCurveU(p);
    const posCurve = desktopShift ? curves.desktopPos : curves.compactPos;
    const lookCurve = desktopShift ? curves.desktopLook : curves.compactLook;
    posCurve.getPoint(u, targetCamPos);
    lookCurve.getPoint(u, targetLookAt);

    // Extra tablet Z breathing room inside Act VII Configurator
    if (isTablet && p >= 0.72 && p < 0.9) {
      targetCamPos.z += smoothRange(p, 0.72, 0.82) * (1 - smoothRange(p, 0.85, 0.92)) * 1.15;
    }

    // Apply responsive radial distance scaling while preserving side & rear angles
    targetCamPos.x *= responsiveZFactor;
    targetCamPos.z *= responsiveZFactor;

    const scalars = sampledScalarsRef.current;
    sampleScalars(
      desktopShift ? DESKTOP_SCALARS : COMPACT_SCALARS,
      p,
      scalars
    );

    // Guarantee sweeping orbital transitions (e.g., Act V->VI, VI->VII) orbit safely outside the bottle
    const minHorizRadius = desktopShift ? 3.85 : 3.55;
    const dx = targetCamPos.x - scalars.offsetX;
    const horizDist = Math.hypot(dx, targetCamPos.z);
    if (targetCamPos.y < 2.8 && horizDist < minHorizRadius) {
      const push = minHorizRadius / Math.max(horizDist, 0.001);
      targetCamPos.x = scalars.offsetX + dx * push;
      targetCamPos.z *= push;
    }

    // Dynamic FOV (55 -> act FOV after preloader releases)
    const targetFov = scrollStore.preloaderDone ? scalars.fov : 55;
    if (camera instanceof THREE.PerspectiveCamera) {
      animRef.current.fov = THREE.MathUtils.damp(
        animRef.current.fov,
        targetFov,
        4.0,
        d
      );
      if (Math.abs(camera.fov - animRef.current.fov) > 0.03) {
        camera.fov = animRef.current.fov;
        camera.updateProjectionMatrix();
      }
      scrollStore.currentFov = animRef.current.fov;
    }

    // Smooth stage X offset
    const dampK = 6.8;
    animRef.current.rootOffsetX = THREE.MathUtils.damp(
      animRef.current.rootOffsetX,
      scalars.offsetX,
      dampK,
      d
    );
    animRef.current.rootOffsetY = THREE.MathUtils.damp(
      animRef.current.rootOffsetY,
      0,
      dampK,
      d
    );

    const bottle = bottleRef.current;
    if (bottle?.rootGroup) {
      bottle.rootGroup.position.x = animRef.current.rootOffsetX;
      bottle.rootGroup.position.y = animRef.current.rootOffsetY;
    }
    if (podiumGroupRef.current) {
      podiumGroupRef.current.position.x = animRef.current.rootOffsetX;
      podiumGroupRef.current.position.y = animRef.current.rootOffsetY;
    }

    // Act V Exploded View timing (cleanly reassembled before Act VI Backlit Silhouette 0.68)
    const explodeIn = smoothRange(p, 0.45, 0.51);
    const reassembleIn = smoothRange(p, 0.57, 0.63);
    const explodeAmount = explodeIn * (1.0 - reassembleIn);

    const bottleScaleY = bottle ? bottle.currentScaleY : 1.0;
    const shoulderDrop = (1.0 - bottleScaleY) * 2.35;

    const manualCapLift = scrollStore.capRemoved ? 0.96 : 0.0;
    const desiredCapLift = Math.max(explodeAmount * 0.92, manualCapLift);
    const desiredAtomizerLift = explodeAmount * 0.42;

    animRef.current.capLift = THREE.MathUtils.damp(
      animRef.current.capLift,
      desiredCapLift,
      desiredCapLift < animRef.current.capLift ? 8.5 : 6.2,
      d
    );
    animRef.current.atomizerLift = THREE.MathUtils.damp(
      animRef.current.atomizerLift,
      desiredAtomizerLift,
      desiredAtomizerLift < animRef.current.atomizerLift ? 8.5 : 6.0,
      d
    );

    if (bottle?.capGroup) {
      bottle.capGroup.position.y = 1.28 - shoulderDrop + animRef.current.capLift;
      bottle.capGroup.rotation.y = animRef.current.capLift * 0.35;
      bottle.capGroup.position.x = THREE.MathUtils.damp(
        bottle.capGroup.position.x,
        scrollStore.capRemoved && explodeAmount < 0.2 ? 0.56 : 0,
        5.5,
        d
      );
      bottle.capGroup.rotation.z = THREE.MathUtils.damp(
        bottle.capGroup.rotation.z,
        scrollStore.capRemoved && explodeAmount < 0.2 ? -0.18 : 0,
        5.5,
        d
      );
    }

    if (bottle?.atomizerGroup) {
      bottle.atomizerGroup.position.y =
        1.32 - shoulderDrop + animRef.current.atomizerLift;
    }

    // Dynamic chapter backlight intensity & edition color morph
    if (backLightRef.current) {
      backLightRef.current.intensity = THREE.MathUtils.damp(
        backLightRef.current.intensity,
        scalars.backIntensity,
        4.5,
        d
      );
      targetLightColor.set(EDITION_PALETTES[scrollStore.previewEdition].light);
      backLightRef.current.color.lerp(targetLightColor, 1 - Math.exp(-4.5 * d));
      // Keep backlight on the far side of the bottle relative to camera
      backLightRef.current.position.set(
        -camera.position.x * 0.35 + animRef.current.rootOffsetX,
        0.35,
        camera.position.z >= 0 ? -2.6 : 2.6
      );
    }

    // Liquid glows richer during Exploded View (Act V) and Backlit Silhouette (Act VI) without flaring
    const silhouetteBoost =
      smoothRange(p, 0.62, 0.69) * (1.0 - smoothRange(p, 0.74, 0.80));
    animRef.current.liquidGlow = THREE.MathUtils.damp(
      animRef.current.liquidGlow,
      1.0 + explodeAmount * 0.36 + silhouetteBoost * 0.32,
      5.0,
      d
    );
    if (bottle?.liquidMaterial) {
      bottle.liquidMaterial.uniforms.uGlowIntensity.value =
        animRef.current.liquidGlow;
    }

    // Mouse parallax on Hero/Acts + slow museum turntable in Act VIII Eclipse
    const inFinale = scrollStore.isFinaleInteractive;
    const inFooter = scrollStore.isFooterActive;
    const allowParallax =
      !scrollStore.isTouchDevice &&
      !scrollStore.reducedMotion &&
      !inFinale &&
      !inFooter;
    const maxRotY = THREE.MathUtils.degToRad(6);
    const maxRotX = THREE.MathUtils.degToRad(3);

    if (inFooter && !scrollStore.reducedMotion) {
      animRef.current.eclipseYaw += d * 0.18;
    } else if (!inFooter) {
      animRef.current.eclipseYaw = THREE.MathUtils.damp(
        animRef.current.eclipseYaw,
        0,
        4.0,
        d
      );
    }

    const targetBottleRotY =
      (allowParallax ? scrollStore.pointerX * maxRotY : 0) +
      animRef.current.eclipseYaw;
    const targetBottleRotX = allowParallax ? scrollStore.pointerY * maxRotX : 0;

    animRef.current.bottleRotY = THREE.MathUtils.damp(
      animRef.current.bottleRotY,
      targetBottleRotY,
      5.5,
      d
    );
    animRef.current.bottleRotX = THREE.MathUtils.damp(
      animRef.current.bottleRotX,
      targetBottleRotX,
      5.5,
      d
    );

    if (bottle?.rootGroup) {
      bottle.rootGroup.rotation.y = animRef.current.bottleRotY;
      bottle.rootGroup.rotation.x = animRef.current.bottleRotX;
    }

    // Seamless Act VII OrbitControls handoff (resets when leaving Act VII either way)
    if (!inFinale) {
      userOrbitingRef.current = false;
    }
    if (inFinale !== prevFinaleRef.current) {
      prevFinaleRef.current = inFinale;
      if (inFinale && controlsRef.current) {
        controlsRef.current.target.copy(currentLookAt);
        controlsRef.current.update();
      }
    }

    const targetRoll = scrollStore.reducedMotion || inFinale ? 0 : scalars.roll;
    animRef.current.roll = THREE.MathUtils.damp(
      animRef.current.roll,
      targetRoll,
      5.5,
      d
    );

    if (!inFinale || !userOrbitingRef.current) {
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPos.x, dampK, d);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPos.y, dampK, d);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPos.z, dampK, d);

      currentLookAt.x = THREE.MathUtils.damp(currentLookAt.x, targetLookAt.x, dampK, d);
      currentLookAt.y = THREE.MathUtils.damp(currentLookAt.y, targetLookAt.y, dampK, d);
      currentLookAt.z = THREE.MathUtils.damp(currentLookAt.z, targetLookAt.z, dampK, d);

      if (inFinale && controlsRef.current) {
        controlsRef.current.target.copy(currentLookAt);
        controlsRef.current.update();
      } else {
        camera.lookAt(currentLookAt);
        if (Math.abs(animRef.current.roll) > 0.0005) {
          camera.rotateZ(animRef.current.roll);
        }
      }
    } else if (controlsRef.current) {
      controlsRef.current.target.x = THREE.MathUtils.damp(
        controlsRef.current.target.x,
        animRef.current.rootOffsetX,
        6.5,
        d
      );
      controlsRef.current.target.y = THREE.MathUtils.damp(
        controlsRef.current.target.y,
        desktopShift ? 0.18 : isTablet ? -0.58 : -0.78,
        6.5,
        d
      );
      controlsRef.current.update();
    }

    scrollStore.velocity = THREE.MathUtils.damp(scrollStore.velocity, 0, 6.0, d);
  });

  return (
    <>
      {/* Studio procedural Lightformer environment */}
      <Environment resolution={256} frames={1}>
        <Lightformer
          form="rect"
          intensity={6.0}
          color="#FFE4C4"
          position={[0, 0.8, -5.2]}
          scale={[3.8, 6.2, 1]}
          rotation={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={3.0}
          color="#DCE8F5"
          position={[-5.4, 0.5, 1.4]}
          scale={[0.8, 6.4, 1]}
          rotation={[0, Math.PI / 2.2, 0]}
        />
        <Lightformer
          form="rect"
          intensity={3.4}
          color="#FFD2A6"
          position={[5.4, 0.3, 1.2]}
          scale={[0.9, 6.0, 1]}
          rotation={[0, -Math.PI / 2.2, 0]}
        />
        <Lightformer
          form="ring"
          intensity={1.8}
          color="#FFF4E6"
          position={[0, 5.5, 0.6]}
          scale={4.5}
          rotation={[Math.PI / 2, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.3}
          color="#F4EDE2"
          position={[0, 0.4, 6.0]}
          scale={[4.5, 3.2, 1]}
          rotation={[0, Math.PI, 0]}
        />
      </Environment>

      {/* Restrained directional studio key & fill + dynamic chapter backlight */}
      <ambientLight intensity={0.22} color="#EDE4D8" />
      <directionalLight position={[3.5, 4.2, 4.0]} intensity={1.35} color="#FFF1DC" />
      <directionalLight position={[-3.8, 1.2, 2.5]} intensity={0.75} color="#C9D8EB" />
      <pointLight
        ref={backLightRef}
        position={[0, 0.35, -2.6]}
        intensity={16}
        distance={10}
        color="#FFD7A8"
      />

      {/* Basalt podium + amber caustic glow */}
      <group ref={podiumGroupRef}>
        <BasaltPodium />
      </group>

      {/* Procedural NOCTURNE №04 Flacon */}
      <PerfumeBottle ref={bottleRef} />

      {/* Ambient dust motes, smoke wisps, ingredient clusters & mist cone */}
      <OlfactoryParticles bottleRef={bottleRef} isMobile={isMobile} />

      {/* Damped 360° OrbitControls enabled strictly inside Act VII (0.75–0.89) */}
      <FinaleOrbitControls
        controlsRef={controlsRef}
        onUserStart={() => {
          userOrbitingRef.current = true;
        }}
      />
    </>
  );
}

function FinaleOrbitControls({
  controlsRef,
  onUserStart,
}: {
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  onUserStart: () => void;
}) {
  const [enabled, setEnabled] = useState(scrollStore.isFinaleInteractive);

  useEffect(() => {
    return subscribeUI(() => {
      setEnabled(scrollStore.isFinaleInteractive);
    });
  }, []);

  return (
    <OrbitControls
      ref={controlsRef}
      enabled={enabled}
      enableZoom={false}
      enablePan={false}
      enableDamping
      dampingFactor={0.06}
      rotateSpeed={0.65}
      minPolarAngle={Math.PI * 0.2}
      maxPolarAngle={Math.PI * 0.54}
      onStart={onUserStart}
    />
  );
}

export default function Scene() {
  const [isMobile, setIsMobile] = useState(false);
  const [dpr, setDpr] = useState<[number, number]>([1, 1.5]);

  useEffect(() => {
    const check = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      setDpr((prev) => (prev[1] === 1 ? prev : mobile ? [1, 1.25] : [1, 1.5]));
    };
    check();
    window.addEventListener("resize", check, { passive: true });
    return () => window.removeEventListener("resize", check);
  }, []);

  return (
    <Canvas
      shadows={false}
      dpr={dpr}
      gl={{
        alpha: true,
        antialias: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.05,
        powerPreference: "high-performance",
      }}
      camera={{ fov: 55, near: 0.1, far: 100, position: [0, -0.45, 6.2] }}
      style={{ width: "100%", height: "100%" }}
    >
      <PerformanceMonitor
        onDecline={() => {
          setDpr([1, 1]);
        }}
      />
      <SceneRig isMobile={isMobile} />
      {!isMobile && (
        <EffectComposer multisampling={0}>
          <Bloom
            mipmapBlur
            levels={4}
            resolutionScale={0.5}
            luminanceThreshold={1.1}
            intensity={0.38}
          />
        </EffectComposer>
      )}
    </Canvas>
  );
}
