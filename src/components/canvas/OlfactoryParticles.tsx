"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { EDITION_PALETTES, scrollStore } from "@/lib/scrollStore";
import type { PerfumeBottleHandle } from "./PerfumeBottle";

interface OlfactoryParticlesProps {
  bottleRef: RefObject<PerfumeBottleHandle | null>;
  isMobile: boolean;
}

const MOTE_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOpacityScale;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    float t = uTime * 0.25 + aPhase;
    p.x += sin(t * 1.1 + p.y * 1.4) * 0.14;
    p.z += cos(t * 0.9 + p.x * 1.2) * 0.14;
    p.y = mod(p.y + uTime * 0.08 + 2.8, 5.6) - 2.8;

    vAlpha = (0.35 + 0.65 * sin(t * 2.1 + aPhase)) * uOpacityScale;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp(aSize * uPixelRatio * (120.0 / -mvPos.z), 1.5, 22.0);
  }
`;

const MOTE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float d = length(c) * 2.0;
    if (d > 1.0) discard;
    float glow = pow(1.0 - d, 2.2);
    gl_FragColor = vec4(uColor, glow * vAlpha * 0.72);
  }
`;

const MIST_VERT = /* glsl */ `
  attribute float aAlpha;
  attribute float aSize;
  uniform float uPixelRatio;
  varying float vAlpha;

  void main() {
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp(aSize * uPixelRatio * (160.0 / -mvPos.z), 1.0, 48.0);
  }
`;

const MIST_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.005) discard;
    vec2 c = gl_PointCoord - vec2(0.5);
    float d = length(c) * 2.0;
    if (d > 1.0) discard;
    float soft = pow(1.0 - d, 1.85);
    gl_FragColor = vec4(uColor, soft * vAlpha);
  }
`;

const SMOKE_VERT = /* glsl */ `
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aBaseX;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uPointSize;
  varying float vFade;

  void main() {
    float span = 4.1;
    float y = mod(position.y + uTime * aSpeed + 1.9, span) - 1.9;
    float x = aBaseX + sin(uTime * 0.25 + aPhase + y * 0.8) * 0.35;
    vec3 p = vec3(x, y, position.z);

    float normY = (y + 1.9) / span;
    vFade = smoothstep(0.0, 0.2, normY) * smoothstep(1.0, 0.72, normY);

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp(uPointSize * uPixelRatio * (38.0 / max(-mvPos.z, 1.0)), 16.0, 260.0);
  }
`;

const SMOKE_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  varying float vFade;

  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    float a = tex.a * uOpacity * vFade;
    if (a <= 0.004) discard;
    gl_FragColor = vec4(tex.rgb, a);
  }
`;

function createSmokeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.05,
    size / 2,
    size / 2,
    size * 0.5
  );
  grad.addColorStop(0, "rgba(220, 202, 182, 0.34)");
  grad.addColorStop(0.45, "rgba(184, 152, 120, 0.14)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function smoothRange(x: number, edge0: number, edge1: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

interface IngredientSpec {
  angle: number;
  radius: number;
  yOffset: number;
  rotSpeed: [number, number];
  scale: [number, number, number];
  phase: number;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export default function OlfactoryParticles({
  bottleRef,
  isMobile,
}: OlfactoryParticlesProps) {
  const moteCount = isMobile ? 36 : 150;
  const smokeCount = isMobile ? 6 : 14;
  const mistCount = isMobile ? 80 : 400;

  const topGroupRef = useRef<THREE.Group>(null);
  const heartGroupRef = useRef<THREE.Group>(null);
  const baseGroupRef = useRef<THREE.Group>(null);

  const expandProgressRef = useRef(0);
  const lastSprayCountRef = useRef(0);
  const mistBurstActiveRef = useRef(false);

  // Ambient dust / gold motes geometry & material
  const { moteGeometry, moteMaterial } = useMemo(() => {
    const rng = seededRandom(401);
    const positions = new Float32Array(moteCount * 3);
    const sizes = new Float32Array(moteCount);
    const phases = new Float32Array(moteCount);

    for (let i = 0; i < moteCount; i++) {
      const angle = rng() * Math.PI * 2;
      const radius = 1.3 + rng() * 3.8;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = (rng() - 0.5) * 5.6;
      positions[i * 3 + 2] = Math.sin(angle) * radius * 0.7 - 0.5;
      sizes[i] = 0.25 + rng() * 0.65;
      phases[i] = rng() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: MOTE_VERT,
      fragmentShader: MOTE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacityScale: { value: 1 },
        uColor: { value: new THREE.Color("#E5C094") },
      },
    });

    return { moteGeometry: geo, moteMaterial: mat };
  }, [moteCount]);

  // GPU-animated curl-noise smoke puffs behind bottle (zero per-frame CPU uploads)
  const { smokeGeometry, smokeTexture, smokeMaterial } = useMemo(() => {
    const rng = seededRandom(709);
    const positions = new Float32Array(smokeCount * 3);
    const phases = new Float32Array(smokeCount);
    const speeds = new Float32Array(smokeCount);
    const baseXs = new Float32Array(smokeCount);

    for (let i = 0; i < smokeCount; i++) {
      const bx = (rng() - 0.5) * 4.2;
      positions[i * 3] = bx;
      positions[i * 3 + 1] = (rng() - 0.5) * 3.6;
      positions[i * 3 + 2] = -1.2 - rng() * 2.2;
      phases[i] = rng() * Math.PI * 2;
      speeds[i] = 0.14 + rng() * 0.16;
      baseXs[i] = bx;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geo.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute("aBaseX", new THREE.BufferAttribute(baseXs, 1));

    const tex = createSmokeTexture();
    const mat = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERT,
      fragmentShader: SMOKE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uPointSize: { value: isMobile ? 15.0 : 18.0 },
        uOpacity: { value: 0.34 },
        uMap: { value: tex },
      },
    });

    return {
      smokeGeometry: geo,
      smokeTexture: tex,
      smokeMaterial: mat,
    };
  }, [smokeCount, isMobile]);

  // Atomized spray mist cone burst pool
  const { mistGeometry, mistMaterial, mistVel, mistAge, mistLife } = useMemo(() => {
    const positions = new Float32Array(mistCount * 3);
    const alphas = new Float32Array(mistCount);
    const sizes = new Float32Array(mistCount);
    const vel = new Float32Array(mistCount * 3);
    const age = new Float32Array(mistCount);
    const life = new Float32Array(mistCount);

    for (let i = 0; i < mistCount; i++) {
      positions[i * 3 + 1] = -99; // parked offscreen
      alphas[i] = 0;
      sizes[i] = 0.28 + Math.random() * 0.65;
      life[i] = 1;
      age[i] = 99;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: MIST_VERT,
      fragmentShader: MIST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPixelRatio: { value: 1 },
        uColor: { value: new THREE.Color("#F4E6D2") },
      },
    });

    return {
      mistGeometry: geo,
      mistMaterial: mat,
      mistVel: vel,
      mistAge: age,
      mistLife: life,
    };
  }, [mistCount]);

  // 3D floating ingredient cluster definitions
  const ingredientData = useMemo(() => {
    const rng = seededRandom(1404);
    const makeList = (
      count: number,
      minR: number,
      maxR: number,
      yBase: number,
      ySpread: number,
      baseScale: [number, number, number]
    ): IngredientSpec[] =>
      Array.from({ length: count }, (_, i) => ({
        angle: (i / count) * Math.PI * 2 + rng() * 0.35,
        radius: minR + rng() * (maxR - minR),
        yOffset: yBase + (rng() - 0.5) * ySpread,
        rotSpeed: [(rng() - 0.5) * 0.8, (rng() - 0.5) * 0.9],
        scale: [
          baseScale[0] * (0.7 + rng() * 0.65),
          baseScale[1] * (0.7 + rng() * 0.65),
          baseScale[2] * (0.7 + rng() * 0.65),
        ],
        phase: rng() * Math.PI * 2,
      }));

    return {
      top: makeList(isMobile ? 4 : 7, 1.55, 2.25, 1.35, 0.75, [0.13, 0.24, 0.13]),
      heart: makeList(isMobile ? 4 : 6, 1.75, 2.45, 0.1, 0.65, [0.22, 0.14, 0.14]),
      base: makeList(isMobile ? 4 : 6, 1.5, 2.15, -0.95, 0.55, [0.13, 0.17, 0.13]),
    };
  }, [isMobile]);

  const sharedGeos = useMemo(() => {
    return {
      shard: new THREE.OctahedronGeometry(1, 0),
      hinoki: new THREE.BoxGeometry(1, 1, 1),
      resin: new THREE.IcosahedronGeometry(1, 1),
    };
  }, []);

  const nozzleWorldPos = useMemo(() => new THREE.Vector3(), []);
  const nozzleWorldQuat = useMemo(() => new THREE.Quaternion(), []);
  const forwardVec = useMemo(() => new THREE.Vector3(), []);
  const rightVec = useMemo(() => new THREE.Vector3(), []);
  const upVec = useMemo(() => new THREE.Vector3(), []);
  const moteTargetColor = useMemo(() => new THREE.Color("#FFE0B0"), []);

  useEffect(() => {
    return () => {
      moteGeometry.dispose();
      moteMaterial.dispose();
      smokeGeometry.dispose();
      smokeTexture.dispose();
      smokeMaterial.dispose();
      mistGeometry.dispose();
      mistMaterial.dispose();
      sharedGeos.shard.dispose();
      sharedGeos.hinoki.dispose();
      sharedGeos.resin.dispose();
    };
  }, [
    moteGeometry,
    moteMaterial,
    smokeGeometry,
    smokeTexture,
    smokeMaterial,
    mistGeometry,
    mistMaterial,
    sharedGeos,
  ]);

  useFrame((state, delta) => {
    const d = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const motionScale = scrollStore.reducedMotion ? 0.12 : 1.0;

    // 1. Update ambient motes shader + gentle edition color tint
    moteMaterial.uniforms.uTime.value = t * motionScale;
    moteMaterial.uniforms.uPixelRatio.value = state.gl.getPixelRatio();
    moteMaterial.uniforms.uOpacityScale.value = scrollStore.reducedMotion ? 0.45 : 1.0;
    const moteTarget = moteTargetColor;
    moteTarget.set(EDITION_PALETTES[scrollStore.previewEdition].rim);
    (moteMaterial.uniforms.uColor.value as THREE.Color).lerp(
      moteTarget,
      1 - Math.exp(-4.0 * d)
    );

    // 2. GPU-driven curl-noise smoke drift (zero CPU buffer uploads)
    smokeMaterial.uniforms.uTime.value = scrollStore.reducedMotion ? 0 : t;
    smokeMaterial.uniforms.uPixelRatio.value = state.gl.getPixelRatio();

    // 3. Act V Exploded-view olfactory ingredient cluster expansion
    const p = scrollStore.progress;
    const expandIn = smoothRange(p, 0.45, 0.51);
    const expandOut = 1.0 - smoothRange(p, 0.57, 0.62);
    const targetExpand = expandIn * expandOut;
    expandProgressRef.current = THREE.MathUtils.damp(
      expandProgressRef.current,
      targetExpand,
      targetExpand < expandProgressRef.current ? 8.5 : 5.0,
      d
    );
    const ex = expandProgressRef.current;

    const updateTier = (
      group: THREE.Group | null,
      specs: IngredientSpec[],
      tierSpeed: number
    ) => {
      if (!group) return;
      group.visible = ex > 0.04;
      if (!group.visible) return;

      const bottleX = bottleRef.current?.rootGroup?.position.x ?? 0;

      for (let i = 0; i < group.children.length; i++) {
        const child = group.children[i];
        const spec = specs[i];
        if (!spec) continue;
        const orbit = spec.angle + t * tierSpeed * motionScale;
        const radius = spec.radius * (0.28 + ex * 0.72);
        const bob = Math.sin(t * 1.15 + spec.phase) * 0.1 * motionScale;
        child.position.set(
          bottleX + Math.cos(orbit) * radius,
          spec.yOffset * ex + bob,
          Math.sin(orbit) * radius * 0.62
        );
        const s = ex;
        child.scale.set(
          spec.scale[0] * s,
          spec.scale[1] * s,
          spec.scale[2] * s
        );
        child.rotation.x += d * spec.rotSpeed[0] * motionScale;
        child.rotation.y += d * spec.rotSpeed[1] * motionScale;
      }
    };

    updateTier(topGroupRef.current, ingredientData.top, 0.16);
    updateTier(heartGroupRef.current, ingredientData.heart, -0.11);
    updateTier(baseGroupRef.current, ingredientData.base, 0.09);

    // 4. Atomized mist cone burst triggered by scrollStore.sprayCount
    mistMaterial.uniforms.uPixelRatio.value = state.gl.getPixelRatio();
    if (scrollStore.sprayCount !== lastSprayCountRef.current) {
      lastSprayCountRef.current = scrollStore.sprayCount;
      mistBurstActiveRef.current = true;

      const anchor = bottleRef.current?.nozzleAnchor;
      if (anchor) {
        anchor.getWorldPosition(nozzleWorldPos);
        anchor.getWorldQuaternion(nozzleWorldQuat);
      } else {
        nozzleWorldPos.set(0, 1.56, 0.25);
        nozzleWorldQuat.identity();
      }

      forwardVec.set(0, 0.16, 1).applyQuaternion(nozzleWorldQuat).normalize();
      rightVec.set(1, 0, 0).applyQuaternion(nozzleWorldQuat).normalize();
      upVec.set(0, 1, 0).applyQuaternion(nozzleWorldQuat).normalize();

      const posAttr = mistGeometry.attributes.position as THREE.BufferAttribute;
      const alphaAttr = mistGeometry.attributes.aAlpha as THREE.BufferAttribute;

      for (let i = 0; i < mistCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const spread = Math.pow(Math.random(), 0.7) * 0.42;
        const speed = 1.6 + Math.random() * 2.8;

        mistVel[i * 3] =
          forwardVec.x * speed +
          rightVec.x * Math.cos(theta) * spread * speed +
          upVec.x * Math.sin(theta) * spread * speed;
        mistVel[i * 3 + 1] =
          forwardVec.y * speed +
          rightVec.y * Math.cos(theta) * spread * speed +
          upVec.y * Math.sin(theta) * spread * speed;
        mistVel[i * 3 + 2] =
          forwardVec.z * speed +
          rightVec.z * Math.cos(theta) * spread * speed +
          upVec.z * Math.sin(theta) * spread * speed;

        mistAge[i] = -Math.random() * 0.16; // micro-staggered plume
        mistLife[i] = 1.2 + Math.random() * 1.15;

        posAttr.setXYZ(
          i,
          nozzleWorldPos.x,
          nozzleWorldPos.y,
          nozzleWorldPos.z
        );
        alphaAttr.setX(i, 0);
      }
      posAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    }

    if (mistBurstActiveRef.current) {
      const posAttr = mistGeometry.attributes.position as THREE.BufferAttribute;
      const alphaAttr = mistGeometry.attributes.aAlpha as THREE.BufferAttribute;
      let alive = 0;

      for (let i = 0; i < mistCount; i++) {
        mistAge[i] += d;
        const a = mistAge[i];
        if (a < 0) {
          alive++;
          continue;
        }
        if (a >= mistLife[i]) {
          alphaAttr.setX(i, 0);
          continue;
        }
        alive++;
        const drag = Math.exp(-d * 2.1);
        mistVel[i * 3] *= drag;
        mistVel[i * 3 + 1] = mistVel[i * 3 + 1] * drag + d * 0.18;
        mistVel[i * 3 + 2] *= drag;

        posAttr.setXYZ(
          i,
          posAttr.getX(i) + mistVel[i * 3] * d,
          posAttr.getY(i) + mistVel[i * 3 + 1] * d,
          posAttr.getZ(i) + mistVel[i * 3 + 2] * d
        );

        const norm = a / mistLife[i];
        const fadeIn = Math.min(1, norm * 7.5);
        const fadeOut = Math.pow(1 - norm, 1.8);
        alphaAttr.setX(i, fadeIn * fadeOut * 0.36);
      }

      posAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;

      if (alive === 0) {
        mistBurstActiveRef.current = false;
      }
    }
  });

  return (
    <group>
      {/* Ambient gold dust motes */}
      <points geometry={moteGeometry} material={moteMaterial} frustumCulled={false} />

      {/* Subtle smoked-hinoki curl smoke puffs (GPU shader) */}
      <points
        geometry={smokeGeometry}
        material={smokeMaterial}
        frustumCulled={false}
      />

      {/* Atomized spray mist cone burst */}
      <points geometry={mistGeometry} material={mistMaterial} frustumCulled={false} />

      {/* TOP NOTE CLUSTER: faceted translucent bergamot/incense crystal shards */}
      <group ref={topGroupRef} visible={false}>
        {ingredientData.top.map((_, idx) => (
          <mesh key={`top-${idx}`} geometry={sharedGeos.shard}>
            <meshPhysicalMaterial
              color="#E8F0F8"
              transparent
              opacity={0.72}
              roughness={0.08}
              metalness={0.08}
              clearcoat={1}
              reflectivity={1}
            />
          </mesh>
        ))}
      </group>

      {/* HEART NOTE CLUSTER: dark charred Japanese hinoki wood blocks */}
      <group ref={heartGroupRef} visible={false}>
        {ingredientData.heart.map((_, idx) => (
          <mesh key={`heart-${idx}`} geometry={sharedGeos.hinoki}>
            <meshStandardMaterial
              color="#221914"
              roughness={0.86}
              metalness={0.12}
              emissive="#5A280A"
              emissiveIntensity={0.22}
            />
          </mesh>
        ))}
      </group>

      {/* BASE NOTE CLUSTER: glowing translucent amber resin droplets */}
      <group ref={baseGroupRef} visible={false}>
        {ingredientData.base.map((_, idx) => (
          <mesh key={`base-${idx}`} geometry={sharedGeos.resin}>
            <meshPhysicalMaterial
              color="#B86B2B"
              transparent
              opacity={0.82}
              roughness={0.14}
              metalness={0.05}
              clearcoat={1}
              emissive="#D48436"
              emissiveIntensity={0.55}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}
