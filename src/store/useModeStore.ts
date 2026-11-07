import { create } from "zustand";

/** Zone capturée, en attente d'être collée au retour au tableau. `rect` : place à l'écran, en pixels CSS. */
export interface PendingCapture {
  src: string; // data URL PNG
  rect: { x: number; y: number; w: number; h: number };
}

/** Capture d'écran en cours de cadrage : l'image de tout l'écran, et où se trouve la fenêtre dedans. */
export interface Shot {
  canvas: HTMLCanvasElement;
  url: string; // aperçu affiché pendant le cadrage
  ox: number; // coin de la fenêtre dans l'image (pixels de l'image)
  oy: number;
  scale: number; // pixels de l'image par pixel CSS
}

interface ModeState {
  /** board : tableau blanc en plein écran ; hidden : fenêtre transparente sur le bureau. */
  mode: "board" | "hidden";
  /** Échange des pages du document et de celles du bureau : ce n'est pas une modification. */
  swapping: boolean;
  /** Boîtes d'outils masquées le temps de prendre la capture. */
  uiHidden: boolean;
  shot: Shot | null;
  capture: PendingCapture | null;
  notice: string | null;
}

export const useModeStore = create<ModeState>(() => ({
  mode: "board",
  swapping: false,
  uiHidden: false,
  shot: null,
  capture: null,
  notice: null,
}));

export const isHidden = () => useModeStore.getState().mode === "hidden";
