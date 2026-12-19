export type BottleVolume = 50 | 100;
export type ActIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type EditionId = 1 | 2 | 3 | 4;

export interface ActDefinition {
  index: ActIndex;
  code: string;
  label: string;
  lens: string;
  scrollTarget: number;
}

export const ACTS: readonly ActDefinition[] = [
  { index: 0, code: "01", label: "MONOLITH", lens: "Low Angle · 38°", scrollTarget: 0.0 },
  { index: 1, code: "02", label: "MACERATION", lens: "85° Profile · 36°", scrollTarget: 0.16 },
  { index: 2, code: "03", label: "ALCHEMICAL CORE", lens: "70mm Macro · 30°", scrollTarget: 0.28 },
  { index: 3, code: "04", label: "BRASS CROWN", lens: "Bird's-Eye · 35°", scrollTarget: 0.40 },
  { index: 4, code: "05", label: "OLFACTORY", lens: "Exploded 140° · 40°", scrollTarget: 0.54 },
  { index: 5, code: "06", label: "SILHOUETTE", lens: "165° Backlit · 37°", scrollTarget: 0.68 },
  { index: 6, code: "07", label: "ATELIER", lens: "Showcase 360° · 38°", scrollTarget: 0.82 },
  { index: 7, code: "08", label: "THE ECLIPSE", lens: "Monolith Hall · 36°", scrollTarget: 0.98 },
] as const;

export interface EditionPalette {
  id: EditionId;
  numeral: string;
  name: string;
  notes: string;
  base: string;
  mid: string;
  rim: string;
  light: string;
  caustic: string;
}

export const EDITION_LIST: readonly EditionPalette[] = [
  {
    id: 1,
    numeral: "№ 01",
    name: "VETIVER NOIR",
    notes: "Haitian Vetiver · Moss · Dark Cedar",
    base: "#071E16",
    mid: "#348262",
    rim: "#B8F0D2",
    light: "#94D6B8",
    caustic: "#489E7A",
  },
  {
    id: 2,
    numeral: "№ 02",
    name: "CADE & ASH",
    notes: "Birch Tar · Smoked Guaiac · Clove",
    base: "#280907",
    mid: "#8D3122",
    rim: "#F5B298",
    light: "#E89A7E",
    caustic: "#B54632",
  },
  {
    id: 3,
    numeral: "№ 03",
    name: "IRIS OBSCUR",
    notes: "Tuscan Orris · Cold Silver · Incense",
    base: "#1B1917",
    mid: "#7D7369",
    rim: "#F2ECE2",
    light: "#E2DBD0",
    caustic: "#A89C8E",
  },
  {
    id: 4,
    numeral: "№ 04",
    name: "SMOKED HINOKI",
    notes: "Charred Hinoki · Bergamot · Ambergris",
    base: "#361504",
    mid: "#B86B2B",
    rim: "#FFE0B0",
    light: "#FFD7A8",
    caustic: "#C97A34",
  },
] as const;

export const EDITION_PALETTES: Record<EditionId, EditionPalette> = {
  1: EDITION_LIST[0],
  2: EDITION_LIST[1],
  3: EDITION_LIST[2],
  4: EDITION_LIST[3],
};

export interface ScrollStore {
  /** Normalized scroll progress 0..1 */
  progress: number;
  /** Instantaneous scroll velocity (smoothed by consumers) */
  velocity: number;
  /** Normalized pointer coordinates -1..1 (desktop only) */
  pointerX: number;
  pointerY: number;
  /** Live camera FOV read by architectural HUD via DOM refs */
  currentFov: number;
  /** Device & accessibility flags */
  isTouchDevice: boolean;
  isMobileViewport: boolean;
  reducedMotion: boolean;
  /** Set true after first WebGL frame renders */
  sceneReady: boolean;
  /** Set true once Preloader finishes fading out */
  preloaderDone: boolean;
  /** Interactive configurator state */
  volume: BottleVolume;
  engraving: string;
  capRemoved: boolean;
  sprayCount: number;
  /** Act VIII live edition preview (default 4 = NOCTURNE № 04) */
  previewEdition: EditionId;
  /** Fullscreen index menu overlay state */
  menuOpen: boolean;
  /** Discrete UI boundary flags */
  isFinaleInteractive: boolean;
  isFooterActive: boolean;
  activeActIndex: ActIndex;
}

export const scrollStore: ScrollStore = {
  progress: 0,
  velocity: 0,
  pointerX: 0,
  pointerY: 0,
  currentFov: 38,
  isTouchDevice: false,
  isMobileViewport: false,
  reducedMotion: false,
  sceneReady: false,
  preloaderDone: false,
  volume: 100,
  engraving: "",
  capRemoved: false,
  sprayCount: 0,
  previewEdition: 4,
  menuOpen: false,
  isFinaleInteractive: false,
  isFooterActive: false,
  activeActIndex: 0,
};

type Listener = () => void;
const uiListeners = new Set<Listener>();

/**
 * Subscribe only to discrete UI boundary changes (never continuous scroll ticks).
 */
export function subscribeUI(listener: Listener): () => void {
  uiListeners.add(listener);
  return () => {
    uiListeners.delete(listener);
  };
}

export function emitUI(): void {
  uiListeners.forEach((listener) => listener());
}

export function setSceneReady(): void {
  if (!scrollStore.sceneReady) {
    scrollStore.sceneReady = true;
    emitUI();
  }
}

export function setPreloaderDone(): void {
  if (!scrollStore.preloaderDone) {
    scrollStore.preloaderDone = true;
    emitUI();
  }
}

export function setVolume(volume: BottleVolume): void {
  if (scrollStore.volume !== volume) {
    scrollStore.volume = volume;
    emitUI();
  }
}

export function setEngraving(value: string): void {
  const sanitized = value.replace(/[^a-zA-Z0-9.\s-]/g, "").slice(0, 6).toUpperCase();
  if (scrollStore.engraving !== sanitized) {
    scrollStore.engraving = sanitized;
    emitUI();
  }
}

export function setCapRemoved(removed: boolean): void {
  if (scrollStore.capRemoved !== removed) {
    scrollStore.capRemoved = removed;
    emitUI();
  }
}

export function triggerSpray(): void {
  scrollStore.capRemoved = true;
  scrollStore.sprayCount += 1;
  emitUI();
}

export function setPreviewEdition(id: EditionId): void {
  if (scrollStore.previewEdition !== id) {
    scrollStore.previewEdition = id;
    emitUI();
  }
}

export function setMenuOpen(open: boolean): void {
  if (scrollStore.menuOpen !== open) {
    scrollStore.menuOpen = open;
    emitUI();
  }
}

export function updateDiscreteScrollFlags(progress: number): void {
  const isFinale = progress >= 0.75 && progress < 0.89;
  const isFooter = progress >= 0.89;

  let act: ActIndex = 0;
  if (progress >= 0.89) act = 7;
  else if (progress >= 0.75) act = 6;
  else if (progress >= 0.62) act = 5;
  else if (progress >= 0.46) act = 4;
  else if (progress >= 0.34) act = 3;
  else if (progress >= 0.22) act = 2;
  else if (progress >= 0.10) act = 1;
  else act = 0;

  let changed = false;
  if (scrollStore.isFinaleInteractive !== isFinale) {
    scrollStore.isFinaleInteractive = isFinale;
    changed = true;
  }
  if (scrollStore.isFooterActive !== isFooter) {
    scrollStore.isFooterActive = isFooter;
    changed = true;
  }
  if (scrollStore.activeActIndex !== act) {
    scrollStore.activeActIndex = act;
    changed = true;
  }
  if (!isFooter && scrollStore.previewEdition !== 4) {
    scrollStore.previewEdition = 4;
    changed = true;
  }
  if (changed) {
    emitUI();
  }
}

export const VOLUME_PRICE: Record<BottleVolume, number> = {
  50: 240,
  100: 360,
};
