export type BottleVolume = 50 | 100;
export type ChapterIndex = 0 | 1 | 2 | 3;

export interface ScrollStore {
  /** Normalized scroll progress 0..1 */
  progress: number;
  /** Instantaneous scroll velocity (smoothed by consumers) */
  velocity: number;
  /** Normalized pointer coordinates -1..1 (desktop only) */
  pointerX: number;
  pointerY: number;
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
  /** Discrete UI boundary flags */
  isFinaleInteractive: boolean;
  activePhaseIndex: ChapterIndex;
}

export const scrollStore: ScrollStore = {
  progress: 0,
  velocity: 0,
  pointerX: 0,
  pointerY: 0,
  isTouchDevice: false,
  isMobileViewport: false,
  reducedMotion: false,
  sceneReady: false,
  preloaderDone: false,
  volume: 100,
  engraving: "",
  capRemoved: false,
  sprayCount: 0,
  isFinaleInteractive: false,
  activePhaseIndex: 0,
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

export function updateDiscreteScrollFlags(progress: number): void {
  const isFinale = progress >= 0.84;
  let chapter: ChapterIndex = 0;
  if (progress >= 0.84) {
    chapter = 3;
  } else if (progress >= 0.56) {
    chapter = 2;
  } else if (progress >= 0.40) {
    chapter = 1;
  } else {
    chapter = 0;
  }

  let changed = false;
  if (scrollStore.isFinaleInteractive !== isFinale) {
    scrollStore.isFinaleInteractive = isFinale;
    changed = true;
  }
  if (scrollStore.activePhaseIndex !== chapter) {
    scrollStore.activePhaseIndex = chapter;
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

export const CHAPTER_SCROLL_TARGETS: Record<ChapterIndex, number> = {
  0: 0.0,
  1: 0.48,
  2: 0.62,
  3: 0.96,
};
