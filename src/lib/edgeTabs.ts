export const EDGE_TAB_H = 48;
const GAP = 4;

export type EdgeTabPlace = { id: string; side: "left" | "right"; y: number };

/** Sous les boutons de fenêtre (œil, −, ×) du coin haut droit, hauts de 48 px plus leur bordure. */
export const WINDOW_BUTTONS_BOTTOM = 49 + GAP;

/**
 * Hauteur de chaque repère : à celle de sa boîte, sans en recouvrir un autre du même bord ni sortir de la fenêtre.
 * `rightTop` : hauteur minimale sur le bord droit, pour ne pas passer sous les boutons de fenêtre.
 */
export function stackEdgeTabs(tabs: EdgeTabPlace[], windowH: number, rightTop = 0): Record<string, number> {
  const result: Record<string, number> = {};
  for (const side of ["left", "right"] as const) {
    const sorted = tabs.filter((t) => t.side === side).sort((a, b) => a.y - b.y || a.id.localeCompare(b.id));
    const top = side === "right" ? rightTop : 0;
    const ys: number[] = [];
    sorted.forEach((t, i) => ys.push(Math.max(t.y, top, i ? ys[i - 1] + EDGE_TAB_H + GAP : 0)));
    let limit = windowH - EDGE_TAB_H;
    for (let i = sorted.length - 1; i >= 0; i--) {
      result[sorted[i].id] = Math.max(top, Math.min(ys[i], limit));
      limit = result[sorted[i].id] - EDGE_TAB_H - GAP;
    }
  }
  return result;
}
