import { create } from "zustand";
import type { Pt } from "../lib/shapes";
import { PAGE_H, PAGE_W, clampView, fitView, zoomViewAt, type View } from "../lib/view";

interface ViewState extends View {
  vw: number; // taille du conteneur
  vh: number;
  ph: number; // hauteur de la page affichée (simple ou double), en coordonnées de page
  fitted: boolean; // vue « ajustée » : suit le redimensionnement de la fenêtre

  setSize: (w: number, h: number) => void; // appelée par Board
  setPageHeight: (ph: number) => void; // appelée par Board quand la page affichée change
  setView: (v: View) => void; // geste utilisateur
  scrollBy: (dy: number) => void; // défilement vertical, en px écran
  zoomAt: (factor: number, cx: number, cy: number) => void;
  fit: () => void;
  actualSize: () => void; // 100 % : 1 px de page = 1 px d'écran
}

export const useViewStore = create<ViewState>((set, get) => {
  const w = window.innerWidth;
  const h = window.innerHeight;

  return {
    ...fitView(w, h),
    vw: w,
    vh: h,
    ph: PAGE_H,
    fitted: true,

    setSize: (vw, vh) => {
      const { fitted, s, x, y, ph } = get();
      if (!fitted) return set({ vw, vh, ...clampView({ s, x, y }, vw, vh, ph) });
      // Vue ajustée : nouvelle échelle, mais on reste au même endroit d'une page double
      const f = fitView(vw, vh, ph);
      set({ vw, vh, ...clampView({ ...f, y: (y * f.s) / s }, vw, vh, ph) });
    },

    setPageHeight: (ph) => {
      const { fitted, s, x, y, vw, vh } = get();
      set(fitted ? { ph, ...fitView(vw, vh, ph) } : { ph, ...clampView({ s, x, y }, vw, vh, ph) });
    },

    setView: (v) => {
      const { vw, vh, ph } = get();
      const c = clampView(v, vw, vh, ph);
      set({ ...c, fitted: c.s <= fitView(vw, vh).s });
    },

    scrollBy: (dy) => {
      const { s, x, y } = get();
      get().setView({ s, x, y: y - dy });
    },

    zoomAt: (factor, cx, cy) => {
      const { s, x, y, vw, vh, ph } = get();
      const c = clampView(zoomViewAt({ s, x, y }, factor, cx, cy), vw, vh, ph);
      set({ ...c, fitted: c.s <= fitView(vw, vh).s });
    },

    fit: () => {
      const { vw, vh, ph } = get();
      set({ ...fitView(vw, vh, ph), fitted: true });
    },

    actualSize: () => {
      const { s, x, y, vw, vh, ph } = get();
      set({ ...clampView(zoomViewAt({ s, x, y }, 1 / s, vw / 2, vh / 2), vw, vh, ph), fitted: false });
    },
  };
});

export function screenToPage(p: Pt): Pt {
  const { s, x, y } = useViewStore.getState();
  return { x: (p.x - x) / s, y: (p.y - y) / s };
}

/** Centre de la partie visible de la page (là où poser ce qu'on importe), en coordonnées de page. */
export function visibleCenter(): Pt {
  const { vw, vh, ph } = useViewStore.getState();
  const c = screenToPage({ x: vw / 2, y: vh / 2 });
  return { x: Math.min(PAGE_W, Math.max(0, c.x)), y: Math.min(ph, Math.max(0, c.y)) };
}

export function pageToScreen(p: Pt): Pt {
  const { s, x, y } = useViewStore.getState();
  return { x: p.x * s + x, y: p.y * s + y };
}
