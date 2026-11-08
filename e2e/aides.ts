import { expect, type Page } from "@playwright/test";

/** Objet tel que rangé dans le store (lecture seule dans les tests). */
export type Obj = Record<string, unknown> & { id: string; kind: string };

/** Ouvre Tableau Libre (version navigateur) et attend que les stores soient exposés (voir src/main.tsx). */
export async function ouvrir(page: Page) {
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto("/");
  await page.waitForFunction(() => "__tl" in window);
  await expect(page.getByRole("button", { name: "Stylo" })).toBeVisible();
  return erreurs;
}

/** Objets de la page affichée. */
export function objets(page: Page): Promise<Obj[]> {
  return page.evaluate(() => {
    const s = (window as any).__tl.board.getState();
    return s.pages.find((p: any) => p.id === s.currentPageId).objects;
  });
}

export function etat<T>(page: Page, f: string): Promise<T> {
  return page.evaluate((src) => new Function("tl", `return (${src})(tl)`)((window as any).__tl), f);
}

export const outil = (page: Page, nom: string) => page.getByRole("button", { name: nom, exact: true }).first().click();

/** Point de la page (coordonnées de la feuille 1920 × 1080) → point de l'écran. */
export function versEcran(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(([px, py]) => {
    const v = (window as any).__tl.view.getState();
    return { x: px * v.s + v.x, y: py * v.s + v.y };
  }, [x, y]);
}

/** Geste à la souris sur l'écran : appui, passage par les points, relâchement. */
export async function geste(page: Page, points: [number, number][], opts: { pas?: number } = {}) {
  const [x0, y0] = points[0];
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (const [x, y] of points.slice(1)) await page.mouse.move(x, y, { steps: opts.pas ?? 8 });
  await page.mouse.up();
}

/** Trait horizontal au milieu du tableau. */
export const trait = (page: Page, y = 400, x1 = 500, x2 = 900) => geste(page, [[x1, y], [x2, y]]);
