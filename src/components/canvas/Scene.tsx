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

  useEffect(() => {
    return () => {
      causticMat.dispose();
    };
  }, [causticMat]);

  useFrame((state) => {
    if (!scrollStore.reducedMotion) {
      causticMat.uniforms.uTime.value = state.clock.elapsedTime;
    }
    const explodeBoost =
      smoothRange(scrollStore.progress, 0.36, 0.52) *
      (1 - smoothRange(scrollStore.progress, 0.66, 0.8));
    causticMat.uniforms.uIntensity.value = 0.62 + explodeBoost * 0.38;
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

interface KeyframePose {
  p: number;
  camX: number;
  camY: number;
  camZ: number;
  lookX: number;
  lookY: number;
  offsetX: number;
}

function samplePose(
  keyframes: KeyframePose[],
  progress: number,
  out: KeyframePose
): void {
  if (progress <= keyframes[0].p) {
    Object.assign(out, keyframes[0]);
    return;
  }
  const last = keyframes[keyframes.length - 1];
  if (progress >= last.p) {
    Object.assign(out, last);
    return;
  }
  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (progress >= a.p && progress <= b.p) {
      const raw = (progress - a.p) / Math.max(b.p - a.p, 0.0001);
      const t = raw * raw * (3 - 2 * raw);
      out.p = progress;
      out.camX = THREE.MathUtils.lerp(a.camX, b.camX, t);
      out.camY = THREE.MathUtils.lerp(a.camY, b.camY, t);
      out.camZ = THREE.MathUtils.lerp(a.camZ, b.camZ, t);
      out.lookX = THREE.MathUtils.lerp(a.lookX, b.lookX, t);
      out.lookY = THREE.MathUtils.lerp(a.lookY, b.lookY, t);
      out.offsetX = THREE.MathUtils.lerp(a.offsetX, b.offsetX, t);
      return;
    }
  }
}

function SceneRig({ isMobile }: SceneRigProps) {
  const bottleRef = useRef<PerfumeBottleHandle | null>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const podiumGroupRef = useRef<THREE.Group>(null);
  const { camera, size } = useThree();

  const readyMarkedRef = useRef(false);
  const targetCamPos = useMemo(() => new THREE.Vector3(0, -0.15, 6.2), []);
  const targetLookAt = useMemo(() => new THREE.Vector3(0, 0.12, 0), []);
  const currentLookAt = useMemo(() => new THREE.Vector3(0, 0.12, 0), []);
  const sampledPoseRef = useRef<KeyframePose>({
    p: 0,
    camX: 0,
    camY: -0.18,
    camZ: 6.2,
    lookX: 0,
    lookY: 0.14,
    offsetX: 0,
  });
  const prevFinaleRef = useRef(false);
  const userOrbitingRef = useRef(false);

  const animRef = useRef({
    capLift: 0,
    atomizerLift: 0,
    bottleRotX: 0,
    bottleRotY: 0,
    liquidGlow: 1,
    fov: 55,
    rootOffsetX: 0,
    rootOffsetY: 0,
  });

  useFrame((_, delta) => {
    const d = Math.min(delta, 0.05);

    // Signal first rendered frame for Preloader gate
    if (!readyMarkedRef.current) {
      readyMarkedRef.current = true;
      setSceneReady();
    }

    const p = scrollStore.progress;
    const isNarrow = size.width / Math.max(size.height, 1) < 0.85;
    const isTablet = size.width >= 768 && size.width < 1100;
    const aspect = size.width / Math.max(size.height, 1);

    // Dynamic Z distance so bottle never clips horizontally on narrow viewports
    const responsiveZFactor =
      aspect < 0.6
        ? 1.52
        : aspect < 0.85
          ? 1.32
          : aspect < 1.25
            ? 1.15
            : 1.0;

    // Smooth camera FOV reveal: 55 -> 38 once preloader releases
    const targetFov = scrollStore.preloaderDone ? 38 : 55;
    if (camera instanceof THREE.PerspectiveCamera) {
      animRef.current.fov = THREE.MathUtils.damp(
        animRef.current.fov,
        targetFov,
        3.2,
        d
      );
      if (Math.abs(camera.fov - animRef.current.fov) > 0.02) {
        camera.fov = animRef.current.fov;
        camera.updateProjectionMatrix();
      }
    }

    // Phase weights (0..1) for exploded parts, glow, and parallax
    const storyIn = smoothRange(p, 0.16, 0.30);
    const explodeIn = smoothRange(p, 0.36, 0.48);
    const reassembleIn = smoothRange(p, 0.60, 0.71);
    const finaleIn = smoothRange(p, 0.80, 0.90);
    const explodeAmount = explodeIn * (1.0 - reassembleIn);

    const desktopShift = !isNarrow && !isTablet;
    const finaleTargetY = desktopShift ? 0.18 : isTablet ? -0.58 : -0.78;
    const finaleCamZ = isTablet ? 9.6 : isNarrow ? 8.3 : 6.7;

    // Unified continuous 5-phase camera & stage curve (eliminates abrupt jumps)
    const keyframes: KeyframePose[] = desktopShift
      ? [
          { p: 0.0, camX: 0.0, camY: -0.18, camZ: 6.2, lookX: 0.0, lookY: 0.14, offsetX: 0.0 },
          { p: 0.28, camX: 0.65, camY: 0.1, camZ: 6.55, lookX: -0.35, lookY: 0.14, offsetX: -1.25 },
          { p: 0.52, camX: 2.25, camY: 1.32, camZ: 8.45, lookX: 0.0, lookY: 0.7, offsetX: 0.85 },
          { p: 0.74, camX: -0.45, camY: 0.04, camZ: 6.92, lookX: 0.0, lookY: 0.14, offsetX: -0.65 },
          { p: 0.9, camX: -0.45, camY: 0.34, camZ: finaleCamZ, lookX: 0.0, lookY: finaleTargetY, offsetX: -1.05 },
        ]
      : [
          { p: 0.0, camX: 0.0, camY: -0.18, camZ: 6.2, lookX: 0.0, lookY: 0.14, offsetX: 0.0 },
          { p: 0.28, camX: 0.45, camY: 0.08, camZ: 6.55, lookX: 0.0, lookY: 0.14, offsetX: 0.0 },
          { p: 0.52, camX: 1.95, camY: 1.25, camZ: 8.45, lookX: 0.0, lookY: 0.68, offsetX: 0.0 },
          { p: 0.74, camX: -0.35, camY: 0.06, camZ: 7.05, lookX: 0.0, lookY: 0.14, offsetX: 0.0 },
          { p: 0.9, camX: 0.0, camY: -0.05, camZ: finaleCamZ, lookX: 0.0, lookY: finaleTargetY, offsetX: 0.0 },
        ];

    const pose = sampledPoseRef.current;
    samplePose(keyframes, p, pose);

    const dampK = 7.5;
    animRef.current.rootOffsetX = THREE.MathUtils.damp(
      animRef.current.rootOffsetX,
      pose.offsetX,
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

    // Dynamic shoulder offset so cap & atomizer sit flush on both 50ml and 100ml bottles
    const bottleScaleY = bottle ? bottle.currentScaleY : 1.0;
    const shoulderDrop = (1.0 - bottleScaleY) * 2.35;

    // Exploded view parts + interactive cap lift in Finale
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
      bottle.atomizerGroup.position.y = 1.32 - shoulderDrop + animRef.current.atomizerLift;
    }

    // Liquid glows brighter during Exploded View
    animRef.current.liquidGlow = THREE.MathUtils.damp(
      animRef.current.liquidGlow,
      1.0 + explodeAmount * 0.85,
      5.5,
      d
    );
    if (bottle?.liquidMaterial) {
      bottle.liquidMaterial.uniforms.uGlowIntensity.value =
        animRef.current.liquidGlow;
    }

    // Desktop-only mouse parallax (±6° Y, ±3° X) during Hero / Story / Reassemble
    const allowParallax =
      !scrollStore.isTouchDevice && !scrollStore.reducedMotion && !scrollStore.isFinaleInteractive;
    const parallaxScale = allowParallax ? 1.0 - finaleIn : 0.0;
    const maxRotY = THREE.MathUtils.degToRad(6);
    const maxRotX = THREE.MathUtils.degToRad(3);

    const targetBottleRotY =
      (scrollStore.pointerX * maxRotY) * parallaxScale +
      storyIn * (1.0 - explodeIn) * 0.28 +
      explodeAmount * 0.12 -
      finaleIn * 0.18;
    const targetBottleRotX = scrollStore.pointerY * maxRotX * parallaxScale;

    animRef.current.bottleRotY = THREE.MathUtils.damp(
      animRef.current.bottleRotY,
      targetBottleRotY,
      6.0,
      d
    );
    animRef.current.bottleRotX = THREE.MathUtils.damp(
      animRef.current.bottleRotX,
      targetBottleRotX,
      6.0,
      d
    );

    if (bottle?.rootGroup) {
      bottle.rootGroup.rotation.y = animRef.current.bottleRotY;
      bottle.rootGroup.rotation.x = animRef.current.bottleRotX;
    }

    // Seamless Finale OrbitControls handoff: keep damping to pose until user starts dragging
    const inFinale = p >= 0.84;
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

    if (!inFinale || !userOrbitingRef.current) {
      targetCamPos.set(pose.camX, pose.camY, pose.camZ * responsiveZFactor);
      targetLookAt.set(
        inFinale ? animRef.current.rootOffsetX : pose.lookX,
        pose.lookY,
        0
      );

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
        finaleTargetY,
        6.5,
        d
      );
      controlsRef.current.update();
    }

    // Gentle velocity decay
    scrollStore.velocity = THREE.MathUtils.damp(scrollStore.velocity, 0, 6.0, d);
  });

  return (
    <>
      {/* Studio procedural Lightformer environment */}
      <Environment resolution={256} frames={1}>
        {/* Strong warm rim light directly behind bottle */}
        <Lightformer
          form="rect"
          intensity={6.0}
          color="#FFE4C4"
          position={[0, 0.8, -5.2]}
          scale={[3.8, 6.2, 1]}
          rotation={[0, 0, 0]}
        />
        {/* Cool-silver left edge strip light */}
        <Lightformer
          form="rect"
          intensity={3.0}
          color="#DCE8F5"
          position={[-5.4, 0.5, 1.4]}
          scale={[0.8, 6.4, 1]}
          rotation={[0, Math.PI / 2.2, 0]}
        />
        {/* Warm-amber right edge strip light */}
        <Lightformer
          form="rect"
          intensity={3.4}
          color="#FFD2A6"
          position={[5.4, 0.3, 1.2]}
          scale={[0.9, 6.0, 1]}
          rotation={[0, -Math.PI / 2.2, 0]}
        />
        {/* Subtle overhead softbox for blackened brass cap specular rim */}
        <Lightformer
          form="ring"
          intensity={1.8}
          color="#FFF4E6"
          position={[0, 5.5, 0.6]}
          scale={4.5}
          rotation={[Math.PI / 2, 0, 0]}
        />
        {/* Soft front bounce fill for cotton-paper label readability */}
        <Lightformer
          form="rect"
          intensity={1.3}
          color="#F4EDE2"
          position={[0, 0.4, 6.0]}
          scale={[4.5, 3.2, 1]}
          rotation={[0, Math.PI, 0]}
        />
      </Environment>

      {/* Restrained directional studio key & fill */}
      <ambientLight intensity={0.22} color="#EDE4D8" />
      <directionalLight position={[3.5, 4.2, 4.0]} intensity={1.35} color="#FFF1DC" />
      <directionalLight position={[-3.8, 1.2, 2.5]} intensity={0.75} color="#C9D8EB" />
      <pointLight position={[0, 0.2, -2.5]} intensity={16} distance={9} color="#FFD7A8" />

      {/* Basalt podium + amber caustic glow */}
      <group ref={podiumGroupRef}>
        <BasaltPodium />
      </group>

      {/* Procedural NOCTURNE №04 Flacon */}
      <PerfumeBottle ref={bottleRef} />

      {/* Ambient dust motes, smoke wisps, ingredient clusters & mist cone */}
      <OlfactoryParticles bottleRef={bottleRef} isMobile={isMobile} />

      {/* Damped 360° OrbitControls enabled strictly inside Finale (0.84–1.00) */}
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
      camera={{ fov: 55, near: 0.1, far: 100, position: [0, -0.18, 6.2] }}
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
