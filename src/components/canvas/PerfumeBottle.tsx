"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import { useFrame } from "@react-three/fiber";
import { MeshTransmissionMaterial } from "@react-three/drei";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  EDITION_PALETTES,
  scrollStore,
  subscribeUI,
  type BottleVolume,
} from "@/lib/scrollStore";

export interface PerfumeBottleHandle {
  rootGroup: THREE.Group | null;
  bottleGroup: THREE.Group | null;
  capGroup: THREE.Group | null;
  atomizerGroup: THREE.Group | null;
  liquidMesh: THREE.Mesh | null;
  nozzleAnchor: THREE.Object3D | null;
  liquidMaterial: THREE.ShaderMaterial | null;
  readonly currentScaleY: number;
}

interface PerfumeBottleProps {
  highQuality?: boolean;
}

const LIQUID_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uTiltX;
  uniform float uTiltZ;
  uniform float uTopY;
  uniform float uHalfW;
  uniform float uHalfD;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying float vHeightNorm;

  void main() {
    vec3 pos = position;
    float heightNorm = clamp((pos.y + uTopY) / (2.0 * uTopY), 0.0, 1.0);
    vHeightNorm = heightNorm;

    // Subtle meniscus + tilt only on upper surface region
    float topMask = smoothstep(0.65, 1.0, heightNorm);
    float edgeX = abs(pos.x) / max(uHalfW, 0.001);
    float edgeZ = abs(pos.z) / max(uHalfD, 0.001);
    float edge = clamp(max(edgeX, edgeZ), 0.0, 1.0);

    float meniscus = pow(edge, 3.5) * 0.048;
    float wave = (sin(pos.x * 4.5 + uTime * 2.1) * 0.009 + cos(pos.z * 5.2 + uTime * 1.7) * 0.007)
      * (1.0 - edge * 0.45);
    float tilt = pos.x * uTiltZ + pos.z * uTiltX;

    pos.y += (meniscus + wave + tilt) * topMask;

    vLocalPos = pos;
    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const LIQUID_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uGlowIntensity;
  uniform vec3 uBaseColor;
  uniform vec3 uMidColor;
  uniform vec3 uRimColor;
  uniform vec3 uLightDir;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying float vHeightNorm;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uLightDir);
    vec3 LSide = normalize(vec3(0.85, 0.5, 0.35));

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);
    float backTrans = pow(clamp(dot(-V, L), 0.0, 1.0), 1.8) + pow(clamp(dot(V, L), 0.0, 1.0), 3.0) * 0.35;
    float sideDiff = max(dot(N, LSide), 0.0);

    // Subtle depth gradient: deep smoked base -> rich translucent midtone near meniscus
    float verticalGrad = smoothstep(0.0, 0.92, vHeightNorm);
    vec3 core = mix(uBaseColor, uMidColor, verticalGrad);

    // Warm internal scattering driven by backlight + subtle pulse
    float caustic = 0.5 + 0.5 * sin(vLocalPos.x * 7.5 + vLocalPos.z * 6.0 + uTime * 0.9);
    float coreLight = (0.38 + backTrans * 0.85 + sideDiff * 0.28 + caustic * 0.08) * uGlowIntensity;
    vec3 color = core * (0.55 + coreLight);

    // Top meniscus catchlight
    float topBand = smoothstep(0.9, 1.0, vHeightNorm);
    color += uRimColor * topBand * (0.35 + fresnel * 0.75) * uGlowIntensity;

    // Bright Fresnel edge glow so glass silhouette reads sharply against #0A0A0C
    color += uRimColor * fresnel * (0.5 + 0.35 * uGlowIntensity);

    // Slight soft darkening right along bottom refraction edge
    color *= mix(0.65, 1.0, smoothstep(0.0, 0.14, vHeightNorm));

    // Clamp peak highlight so Bloom produces a soft luxury halo without flaring
    color = min(color, vec3(1.22));
    gl_FragColor = vec4(color, 1.0);
  }
`;

function createLabelTextures(volume: BottleVolume): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const width = 1024;
  const height = 1280;

  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = width;
  colorCanvas.height = height;
  const ctx = colorCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext("2d")!;

  // Cotton ivory paper base with warm tone
  ctx.fillStyle = "#EDE6D8";
  ctx.fillRect(0, 0, width, height);

  bCtx.fillStyle = "#888888";
  bCtx.fillRect(0, 0, width, height);

  // Subtle cotton paper grain & fiber flecks
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const w = 1 + Math.random() * 2.5;
    const h = 1 + Math.random() * 1.4;
    const alpha = 0.015 + Math.random() * 0.035;
    ctx.fillStyle = i % 2 === 0 ? `rgba(110, 96, 78, ${alpha})` : `rgba(255, 252, 245, ${alpha})`;
    ctx.fillRect(x, y, w, h);

    const bVal = 120 + Math.floor(Math.random() * 32);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fillRect(x, y, w, h);
  }

  // Subtle deckle/embossed inner frame
  const pad = 64;
  ctx.strokeStyle = "#1E1915";
  ctx.lineWidth = 3;
  ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

  ctx.strokeStyle = "rgba(184, 107, 43, 0.5)";
  ctx.lineWidth = 2;
  ctx.strokeRect(pad + 18, pad + 18, width - (pad + 18) * 2, height - (pad + 18) * 2);

  bCtx.strokeStyle = "#525252";
  bCtx.lineWidth = 5;
  bCtx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

  // Draw debossed letterpress helper
  const drawLetterpress = (
    text: string,
    y: number,
    font: string,
    color: string,
    bumpShade: string
  ) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, width / 2, y);

    bCtx.font = font;
    bCtx.fillStyle = bumpShade;
    bCtx.textAlign = "center";
    bCtx.textBaseline = "middle";
    bCtx.fillText(text, width / 2, y);
  };

  drawLetterpress(
    "M A I S O N   N O C T U R N E",
    205,
    "500 28px Georgia, serif",
    "#3B322A",
    "#585858"
  );

  // Fine hairline divider
  ctx.fillStyle = "#B86B2B";
  ctx.fillRect(width / 2 - 90, 265, 180, 2);

  // Main title NOCTURNE
  drawLetterpress(
    "NOCTURNE",
    455,
    "400 124px Georgia, serif",
    "#141210",
    "#353535"
  );

  // Edition number
  drawLetterpress(
    "№  0 4",
    595,
    "italic 400 68px Georgia, serif",
    "#8E5120",
    "#444444"
  );

  // Center rule
  ctx.fillStyle = "#2A2420";
  ctx.fillRect(width / 2 - 140, 710, 280, 2);

  // Notes & Concentration
  drawLetterpress(
    "SMOKED HINOKI · AMBERGRIS",
    785,
    "400 26px ui-monospace, monospace",
    "#3B322A",
    "#606060"
  );

  drawLetterpress(
    "EXTRAIT DE PARFUM  ·  32%",
    845,
    "500 24px ui-monospace, monospace",
    "#1A1613",
    "#585858"
  );

  drawLetterpress(
    "180 DAYS COLD MACERATION",
    905,
    "400 20px ui-monospace, monospace",
    "#665A4C",
    "#6C6C6C"
  );

  // Bottom volume readout
  const volText = volume === 50 ? "50 ML  ·  1.7 FL.OZ." : "100 ML  ·  3.4 FL.OZ.";
  drawLetterpress(
    volText,
    1080,
    "500 28px ui-monospace, monospace",
    "#1A1613",
    "#505050"
  );

  drawLetterpress(
    "PARIS  ·  KYOTO",
    1145,
    "400 20px ui-monospace, monospace",
    "#6B5F52",
    "#6E6E6E"
  );

  // Light subtle vignette on paper edges
  const grad = ctx.createRadialGradient(
    width / 2,
    height / 2,
    width * 0.25,
    width / 2,
    height / 2,
    height * 0.72
  );
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(28, 22, 16, 0.14)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

function createEngravingTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (text.trim().length > 0) {
    // Subtle diamond/frosted etch backing glow
    const spaced = text.toUpperCase().split("").join("  ");
    ctx.font = "500 72px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Soft etched halo
    ctx.shadowColor = "rgba(212, 163, 115, 0.65)";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "rgba(244, 232, 212, 0.92)";
    ctx.fillText(spaced, canvas.width / 2, canvas.height / 2);

    // Fine engraved bevel pass
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(212, 163, 115, 0.85)";
    ctx.strokeText(spaced, canvas.width / 2, canvas.height / 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createBrushedBrassTextures(): {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d")!;

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext("2d")!;

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = "#525252";
  rCtx.fillRect(0, 0, size, size);

  // Fine horizontal circumferential lathe brush strokes
  for (let y = 0; y < size; y++) {
    const streak = 110 + Math.floor(Math.random() * 38);
    bCtx.fillStyle = `rgb(${streak},${streak},${streak})`;
    bCtx.fillRect(0, y, size, 1);

    const rough = 54 + Math.floor(Math.random() * 52);
    rCtx.fillStyle = `rgb(${rough},${rough},${rough})`;
    rCtx.fillRect(0, y, size, 1);

    // Occasional micro-scratch highlight
    if (Math.random() < 0.06) {
      const startX = Math.random() * size;
      const len = 40 + Math.random() * 180;
      bCtx.fillStyle = "rgba(210,210,210,0.45)";
      bCtx.fillRect(startX, y, len, 1);
      rCtx.fillStyle = "rgba(28,28,28,0.5)";
      rCtx.fillRect(startX, y, len, 1);
    }
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 1.5);
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 1.5);
  roughnessMap.needsUpdate = true;

  return { bumpMap, roughnessMap };
}

function createLiquidGeometry(width: number, height: number, depth: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth, 20, 12, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const hw = width / 2;
  const hd = depth / 2;
  const r = 0.085;

  // Gently round vertical corners so liquid nestles inside the beveled glass monolith
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const cx = Math.max(-hw + r, Math.min(hw - r, x));
    const cz = Math.max(-hd + r, Math.min(hd - r, z));
    const dx = x - cx;
    const dz = z - cz;
    const len = Math.hypot(dx, dz);
    if (len > 0.0001 && len > r) {
      pos.setXYZ(i, cx + (dx / len) * r, y, cz + (dz / len) * r);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

const PerfumeBottle = forwardRef<PerfumeBottleHandle, PerfumeBottleProps>(
  function PerfumeBottle(_props, ref) {
    const rootGroupRef = useRef<THREE.Group>(null);
    const bottleGroupRef = useRef<THREE.Group>(null);
    const capGroupRef = useRef<THREE.Group>(null);
    const atomizerGroupRef = useRef<THREE.Group>(null);
    const liquidMeshRef = useRef<THREE.Mesh>(null);
    const nozzleAnchorRef = useRef<THREE.Object3D>(null);

    const labelMeshMatRef = useRef<THREE.MeshStandardMaterial>(null);
    const engravingMatRef = useRef<THREE.MeshStandardMaterial>(null);
    const baseGlowMatRef = useRef<THREE.MeshBasicMaterial>(null);

    // Smooth mutable animation values
    const morphRef = useRef({
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      liquidScaleY: 1,
      tiltX: 0,
      tiltZ: 0,
    });

    // Build procedural geometries once
    const geometries = useMemo(() => {
      const outerGlass = new RoundedBoxGeometry(1.62, 2.35, 0.86, 6, 0.11);
      const innerBaseSlab = new RoundedBoxGeometry(1.38, 0.38, 0.64, 4, 0.075);
      const shoulderNeck = new THREE.CylinderGeometry(0.285, 0.34, 0.24, 36);
      const liquid = createLiquidGeometry(1.36, 1.56, 0.62);

      // Curved capillary dip tube descending into bottom corner
      const tubeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 1.18, 0),
        new THREE.Vector3(0.02, 0.5, 0.02),
        new THREE.Vector3(0.11, -0.18, -0.04),
        new THREE.Vector3(0.24, -0.66, -0.12),
      ]);
      const dipTube = new THREE.TubeGeometry(tubeCurve, 28, 0.018, 10, false);

      // Heavy beveled cylindrical blackened-brass cap via LatheGeometry
      const capProfile = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.32, 0.0),
        new THREE.Vector2(0.36, 0.04),
        new THREE.Vector2(0.37, 0.09),
        new THREE.Vector2(0.37, 0.64),
        new THREE.Vector2(0.34, 0.72),
        new THREE.Vector2(0.26, 0.75),
        new THREE.Vector2(0.0, 0.75),
      ];
      const cap = new THREE.LatheGeometry(capProfile, 56);

      return {
        outerGlass,
        innerBaseSlab,
        shoulderNeck,
        liquid,
        dipTube,
        cap,
      };
    }, []);

    // Custom liquid GLSL ShaderMaterial (opaque core refracted cleanly by outer glass)
    const liquidMaterial = useMemo(() => {
      return new THREE.ShaderMaterial({
        vertexShader: LIQUID_VERTEX_SHADER,
        fragmentShader: LIQUID_FRAGMENT_SHADER,
        transparent: false,
        depthWrite: true,
        uniforms: {
          uTime: { value: 0 },
          uTiltX: { value: 0 },
          uTiltZ: { value: 0 },
          uTopY: { value: 0.78 },
          uHalfW: { value: 0.68 },
          uHalfD: { value: 0.31 },
          uGlowIntensity: { value: 1.0 },
          uBaseColor: { value: new THREE.Color("#361504") },
          uMidColor: { value: new THREE.Color("#B86B2B") },
          uRimColor: { value: new THREE.Color("#FFE0B0") },
          uLightDir: { value: new THREE.Vector3(0, 0.35, -1) },
        },
      });
    }, []);

    // Pre-allocated scratch objects for zero GC inside useFrame
    const targetColors = useMemo(
      () => ({
        base: new THREE.Color("#361504"),
        mid: new THREE.Color("#B86B2B"),
        rim: new THREE.Color("#FFE0B0"),
        lightDir: new THREE.Vector3(0, 0.35, -1),
      }),
      []
    );

    // Procedural brushed metal textures (static)
    const brassTextures = useMemo(() => createBrushedBrassTextures(), []);

    // Refs to currently bound dynamic textures for clean disposal
    const activeLabelTexturesRef = useRef<{
      map: THREE.CanvasTexture;
      bumpMap: THREE.CanvasTexture;
    } | null>(null);
    const activeEngravingTexRef = useRef<THREE.CanvasTexture | null>(null);

    // Expose handles to Scene choreography & particle spray emitter
    useImperativeHandle(ref, () => ({
      get rootGroup() {
        return rootGroupRef.current;
      },
      get bottleGroup() {
        return bottleGroupRef.current;
      },
      get capGroup() {
        return capGroupRef.current;
      },
      get atomizerGroup() {
        return atomizerGroupRef.current;
      },
      get liquidMesh() {
        return liquidMeshRef.current;
      },
      get nozzleAnchor() {
        return nozzleAnchorRef.current;
      },
      get liquidMaterial() {
        return liquidMaterial;
      },
      get currentScaleY() {
        return morphRef.current.scaleY;
      },
    }));

    // Initialize and update cotton-paper label & engraving textures only on discrete changes
    useEffect(() => {
      let lastVolume: BottleVolume | null = null;
      let lastEngraving: string | null = null;

      const syncTextures = () => {
        if (lastVolume !== scrollStore.volume && labelMeshMatRef.current) {
          lastVolume = scrollStore.volume;
          const prev = activeLabelTexturesRef.current;
          const next = createLabelTextures(scrollStore.volume);
          activeLabelTexturesRef.current = next;
          labelMeshMatRef.current.map = next.map;
          labelMeshMatRef.current.bumpMap = next.bumpMap;
          labelMeshMatRef.current.needsUpdate = true;
          if (prev) {
            prev.map.dispose();
            prev.bumpMap.dispose();
          }
        }

        if (lastEngraving !== scrollStore.engraving && engravingMatRef.current) {
          lastEngraving = scrollStore.engraving;
          const prev = activeEngravingTexRef.current;
          const next = createEngravingTexture(scrollStore.engraving);
          activeEngravingTexRef.current = next;
          engravingMatRef.current.map = next;
          engravingMatRef.current.opacity = scrollStore.engraving.length > 0 ? 0.96 : 0;
          engravingMatRef.current.needsUpdate = true;
          if (prev) {
            prev.dispose();
          }
        }
      };

      syncTextures();
      const unsubscribe = subscribeUI(syncTextures);

      return () => {
        unsubscribe();
      };
    }, []);

    // Cleanup all custom GPU resources on unmount
    useEffect(() => {
      return () => {
        Object.values(geometries).forEach((g) => g.dispose());
        liquidMaterial.dispose();
        brassTextures.bumpMap.dispose();
        brassTextures.roughnessMap.dispose();
        if (activeLabelTexturesRef.current) {
          activeLabelTexturesRef.current.map.dispose();
          activeLabelTexturesRef.current.bumpMap.dispose();
        }
        if (activeEngravingTexRef.current) {
          activeEngravingTexRef.current.dispose();
        }
      };
    }, [geometries, liquidMaterial, brassTextures]);

    // Continuous smooth physics-free morphing & meniscus reaction (ZERO React state updates)
    useFrame((state, delta) => {
      const d = Math.min(delta, 0.05);
      const t = state.clock.elapsedTime;
      const m = morphRef.current;

      const is50 = scrollStore.volume === 50;
      const targetScaleX = is50 ? 0.87 : 1.0;
      const targetScaleY = is50 ? 0.84 : 1.0;
      const targetScaleZ = is50 ? 0.88 : 1.0;
      const targetLiquidY = is50 ? 0.92 : 1.0;

      m.scaleX = THREE.MathUtils.damp(m.scaleX, targetScaleX, 4.5, d);
      m.scaleY = THREE.MathUtils.damp(m.scaleY, targetScaleY, 4.5, d);
      m.scaleZ = THREE.MathUtils.damp(m.scaleZ, targetScaleZ, 4.5, d);
      m.liquidScaleY = THREE.MathUtils.damp(m.liquidScaleY, targetLiquidY, 4.2, d);

      if (bottleGroupRef.current) {
        bottleGroupRef.current.scale.set(m.scaleX, m.scaleY, m.scaleZ);
        // outerGlass half-height is 1.175; shift down so bottom always rests on basalt plinth
        bottleGroupRef.current.position.y = -(1 - m.scaleY) * 1.175;
      }

      // Smoothly tilt meniscus with Lenis scroll velocity
      const vel = scrollStore.reducedMotion ? 0 : scrollStore.velocity;
      const targetTiltX = THREE.MathUtils.clamp(vel * 0.0045, -0.09, 0.09);
      const targetTiltZ = THREE.MathUtils.clamp(
        scrollStore.pointerX * 0.032 + vel * 0.0022,
        -0.08,
        0.08
      );
      m.tiltX = THREE.MathUtils.damp(m.tiltX, targetTiltX, 6, d);
      m.tiltZ = THREE.MathUtils.damp(m.tiltZ, targetTiltZ, 5, d);

      liquidMaterial.uniforms.uTime.value = scrollStore.reducedMotion ? 0 : t;
      liquidMaterial.uniforms.uTiltX.value = m.tiltX;
      liquidMaterial.uniforms.uTiltZ.value = m.tiltZ;

      // Live edition color morphing for Act VIII Eclipse collection preview
      const palette = EDITION_PALETTES[scrollStore.previewEdition];
      const colorAlpha = 1 - Math.exp(-8.5 * d);
      targetColors.base.set(palette.base);
      targetColors.mid.set(palette.mid);
      targetColors.rim.set(palette.rim);
      (liquidMaterial.uniforms.uBaseColor.value as THREE.Color).lerp(
        targetColors.base,
        colorAlpha
      );
      (liquidMaterial.uniforms.uMidColor.value as THREE.Color).lerp(
        targetColors.mid,
        colorAlpha
      );
      (liquidMaterial.uniforms.uRimColor.value as THREE.Color).lerp(
        targetColors.rim,
        colorAlpha
      );
      if (baseGlowMatRef.current) {
        baseGlowMatRef.current.color.lerp(targetColors.mid, colorAlpha);
      }

      // Keep backlit glow oriented opposite the active camera (incl. 165° Act VI silhouette)
      targetColors.lightDir
        .set(-state.camera.position.x, 0.35, -state.camera.position.z)
        .normalize();
      (liquidMaterial.uniforms.uLightDir.value as THREE.Vector3).lerp(
        targetColors.lightDir,
        1 - Math.exp(-5.0 * d)
      );

      if (liquidMeshRef.current) {
        liquidMeshRef.current.scale.set(1, m.liquidScaleY, 1);
        liquidMeshRef.current.position.y = -0.04 - (1 - m.liquidScaleY) * 0.72;
      }
    });

    return (
      <group ref={rootGroupRef}>
        {/* Main bottle body group (scales smoothly on 50ml / 100ml switch) */}
        <group ref={bottleGroupRef} position={[0, 0, 0]}>
          {/* Heavy thick crystal base slab (~18% bottle height) */}
          <mesh
            geometry={geometries.innerBaseSlab}
            position={[0, -0.96, 0]}
          >
            <meshPhysicalMaterial
              color="#D9C3A3"
              transparent
              opacity={0.18}
              roughness={0.08}
              metalness={0.05}
              reflectivity={0.9}
              depthWrite={false}
            />
          </mesh>

          {/* Subtle edition-tinted base bounce gleam inside thick crystal bottom */}
          <mesh position={[0, -1.14, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[1.22, 0.48]} />
            <meshBasicMaterial
              ref={baseGlowMatRef}
              color="#B86B2B"
              transparent
              opacity={0.28}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>

          {/* Inner amber liquid with custom meniscus shader */}
          <mesh
            ref={liquidMeshRef}
            geometry={geometries.liquid}
            material={liquidMaterial}
            position={[0, -0.04, 0]}
          />

          {/* Curved inner capillary dip tube */}
          <mesh geometry={geometries.dipTube}>
            <meshPhysicalMaterial
              color="#F4ECE0"
              transparent
              opacity={0.34}
              roughness={0.12}
              metalness={0.0}
              clearcoat={1}
              depthWrite={false}
            />
          </mesh>

          {/* Molded glass shoulder neck */}
          <mesh
            geometry={geometries.shoulderNeck}
            position={[0, 1.24, 0]}
          >
            <meshPhysicalMaterial
              color="#F4EFE6"
              transparent
              opacity={0.42}
              roughness={0.05}
              ior={1.52}
              clearcoat={1}
              reflectivity={1}
              depthWrite={false}
            />
          </mesh>

          {/* Outer Saverglass crystal monolith */}
          <mesh geometry={geometries.outerGlass}>
            <MeshTransmissionMaterial
              ior={1.52}
              thickness={1.4}
              chromaticAberration={0.03}
              roughness={0.04}
              transmission={1}
              resolution={256}
              samples={4}
              anisotropy={0.1}
              distortion={0.02}
              distortionScale={0.15}
              temporalDistortion={0}
              clearcoat={1}
              clearcoatRoughness={0.03}
              attenuationColor="#FFFFFF"
              attenuationDistance={3.2}
              backside={false}
              color="#FFFFFF"
            />
          </mesh>

          {/* Subtle recessed dark frame behind cotton label */}
          <mesh position={[0, 0.08, 0.427]}>
            <planeGeometry args={[1.07, 1.33]} />
            <meshStandardMaterial
              color="#1A1512"
              roughness={0.85}
              metalness={0.15}
            />
          </mesh>

          {/* Recessed cotton-paper label with debossed bump map */}
          <mesh position={[0, 0.08, 0.434]}>
            <planeGeometry args={[1.02, 1.28]} />
            <meshStandardMaterial
              ref={labelMeshMatRef}
              color="#FFFFFF"
              roughness={0.92}
              metalness={0.02}
              bumpScale={0.018}
            />
          </mesh>

          {/* Dynamic live engraving plate on front lower crystal glass */}
          <mesh position={[0, -0.78, 0.438]}>
            <planeGeometry args={[1.18, 0.29]} />
            <meshStandardMaterial
              ref={engravingMatRef}
              transparent
              opacity={0}
              depthWrite={false}
              roughness={0.35}
              metalness={0.65}
              color="#F4E8D4"
              emissive="#D4A373"
              emissiveIntensity={0.45}
            />
          </mesh>

          {/* Thin metallic shoulder collar ring */}
          <mesh position={[0, 1.19, 0]}>
            <cylinderGeometry args={[0.325, 0.345, 0.055, 48]} />
            <meshPhysicalMaterial
              color="#D4A373"
              metalness={0.96}
              roughness={0.22}
              anisotropy={0.65}
            />
          </mesh>
        </group>

        {/* Atomizer Assembly (separates upward in Exploded View) */}
        <group ref={atomizerGroupRef} position={[0, 1.34, 0]}>
          {/* Lower hidden valve stem (visible during exploded view) */}
          <mesh position={[0, -0.22, 0]}>
            <cylinderGeometry args={[0.045, 0.032, 0.32, 20]} />
            <meshStandardMaterial
              color="#C89F72"
              metalness={0.9}
              roughness={0.28}
            />
          </mesh>

          {/* Crimped blackened brass ferrule */}
          <mesh position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.255, 0.285, 0.16, 42]} />
            <meshPhysicalMaterial
              color="#221D18"
              metalness={0.94}
              roughness={0.28}
              bumpMap={brassTextures.bumpMap}
              bumpScale={0.008}
              roughnessMap={brassTextures.roughnessMap}
              anisotropy={0.8}
            />
          </mesh>

          {/* Gold trim groove */}
          <mesh position={[0, 0.11, 0]}>
            <cylinderGeometry args={[0.242, 0.242, 0.025, 42]} />
            <meshStandardMaterial
              color="#D4A373"
              metalness={0.98}
              roughness={0.18}
            />
          </mesh>

          {/* Actuator button */}
          <mesh position={[0, 0.22, 0]}>
            <cylinderGeometry args={[0.165, 0.175, 0.19, 36]} />
            <meshPhysicalMaterial
              color="#1A1613"
              metalness={0.92}
              roughness={0.26}
              anisotropy={0.75}
            />
          </mesh>

          {/* Front recessed spray nozzle facing +Z */}
          <mesh position={[0, 0.225, 0.165]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.036, 0.036, 0.035, 24]} />
            <meshStandardMaterial
              color="#D4A373"
              metalness={0.95}
              roughness={0.2}
            />
          </mesh>
          <mesh position={[0, 0.225, 0.184]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.015, 0.015, 0.01, 16]} />
            <meshBasicMaterial color="#060505" />
          </mesh>

          {/* World-space anchor for mist cone burst origin */}
          <object3D ref={nozzleAnchorRef} position={[0, 0.225, 0.21]} />
        </group>

        {/* Heavy anisotropic brushed blackened-brass cylindrical cap */}
        <group ref={capGroupRef} position={[0, 1.30, 0]}>
          <mesh geometry={geometries.cap}>
            <meshPhysicalMaterial
              color="#211C17"
              metalness={0.95}
              roughness={0.24}
              bumpMap={brassTextures.bumpMap}
              bumpScale={0.012}
              roughnessMap={brassTextures.roughnessMap}
              anisotropy={0.85}
              clearcoat={0.25}
              clearcoatRoughness={0.3}
            />
          </mesh>

          {/* Burnished gold cap base ring */}
          <mesh position={[0, 0.025, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.34, 0.011, 12, 56]} />
            <meshStandardMaterial
              color="#D4A373"
              metalness={0.98}
              roughness={0.2}
            />
          </mesh>

          {/* Top crown gold inlay ring */}
          <mesh position={[0, 0.752, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.17, 0.195, 48]} />
            <meshStandardMaterial
              color="#D4A373"
              metalness={0.98}
              roughness={0.18}
              emissive="#D4A373"
              emissiveIntensity={0.2}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      </group>
    );
  }
);

export default PerfumeBottle;
