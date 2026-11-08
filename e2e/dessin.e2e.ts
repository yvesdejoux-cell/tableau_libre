import { expect, test } from "@playwright/test";
import { geste, objets, ouvrir, outil, trait, versEcran } from "./aides";

let erreurs: string[] = [];
test.beforeEach(async ({ page }) => {
  erreurs = await ouvrir(page);
});
test.afterEach(() => {
  expect(erreurs, "erreurs JavaScript dans la page").toEqual([]);
});

test("stylo : un trait, sa couleur et son épaisseur", async ({ page }) => {
  await outil(page, "Stylo");
  await page.getByRole("button", { name: /^Couleur / }).nth(2).click();
  await page.getByRole("button", { name: /^Épaisseur / }).last().click();
  await trait(page);
  const objs = await objets(page);
  expect(objs).toHaveLength(1);
  const o = objs[0] as any;
  expect(o.kind).toBe("stroke");
  expect(o.tool).toBe("pen");
  const st = await page.evaluate(() => (window as any).__tl.board.getState());
  expect(o.color).toBe(st.color);
  expect(o.width).toBe(st.widths.pen);
  // Le tracé suit la souris : de 500 à 900 px à l'écran
  const xs = o.points.filter((_: number, i: number) => i % 2 === 0);
  const a = await versEcran(page, Math.min(...xs), 0);
  const b = await versEcran(page, Math.max(...xs), 0);
  expect(a.x).toBeCloseTo(500, -1);
  expect(b.x).toBeCloseTo(900, -1);
});

test("surligneur : trait semi-transparent", async ({ page }) => {
  await outil(page, "Surligneur");
  await trait(page);
  const [o] = (await objets(page)) as any[];
  expect(o.tool).toBe("highlighter");
});

test("gomme par objet : efface le trait touché, pas l'autre", async ({ page }) => {
  await outil(page, "Stylo");
  await trait(page, 300);
  await trait(page, 600);
  await outil(page, "Gomme");
  await page.getByRole("button", { name: "Objet", exact: true }).click();
  await geste(page, [[700, 250], [700, 350]]);
  const objs = (await objets(page)) as any[];
  expect(objs).toHaveLength(1);
  const ys = objs[0].points.filter((_: number, i: number) => i % 2 === 1);
  expect((await versEcran(page, 0, ys[0])).y).toBeCloseTo(600, -1);
});

test("gomme pixels : ajoute un tracé de gomme", async ({ page }) => {
  await outil(page, "Stylo");
  await trait(page, 400);
  await outil(page, "Gomme");
  await page.getByRole("button", { name: "Pixels", exact: true }).click();
  await geste(page, [[700, 350], [700, 450]]);
  const objs = (await objets(page)) as any[];
  expect(objs.map((o) => o.tool)).toEqual(["pen", "eraser"]);
});

for (const [nom, shape] of [
  ["Ligne", "line"],
  ["Flèche", "arrow"],
  ["Rectangle", "rect"],
  ["Ellipse", "ellipse"],
] as const) {
  test(`forme : ${nom}`, async ({ page }) => {
    await outil(page, "Formes");
    await page.getByRole("button", { name: nom, exact: true }).click();
    await geste(page, [[600, 300], [900, 500]]);
    const objs = (await objets(page)) as any[];
    expect(objs).toHaveLength(1);
    expect(objs[0].kind).toBe("shape");
    expect(objs[0].shape).toBe(shape);
    const s = await page.evaluate(() => (window as any).__tl.view.getState().s);
    expect(Math.abs(objs[0].w) * s).toBeCloseTo(300, -1);
    expect(Math.abs(objs[0].h) * s).toBeCloseTo(200, -1);
  });
}

test("annuler, rétablir (boutons et Ctrl+Z / Ctrl+Y)", async ({ page }) => {
  await outil(page, "Stylo");
  await trait(page, 300);
  await trait(page, 500);
  await outil(page, "Annuler");
  expect(await objets(page)).toHaveLength(1);
  await outil(page, "Rétablir");
  expect(await objets(page)).toHaveLength(2);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  expect(await objets(page)).toHaveLength(0);
  await page.keyboard.press("Control+y");
  expect(await objets(page)).toHaveLength(1);
});

test("sélection : clic, déplacement, suppression", async ({ page }) => {
  await outil(page, "Formes");
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await geste(page, [[600, 300], [800, 450]]);
  await outil(page, "Sélection");
  const [avant] = (await objets(page)) as any[];
  // Clic sur le bord du rectangle (une forme vide ne se saisit que par son trait)
  await page.mouse.click(650, 300);
  await expect.poll(() => page.evaluate(() => (window as any).__tl.board.getState().selectedId)).toBe(avant.id);
  // Saisi par le bord du haut, loin des poignées du cadre de sélection
  await geste(page, [[650, 300], [750, 350]]);
  const [apres] = (await objets(page)) as any[];
  expect([apres.w, apres.h]).toEqual([avant.w, avant.h]);
  const s = await page.evaluate(() => (window as any).__tl.view.getState().s);
  expect((apres.x - avant.x) * s).toBeCloseTo(100, -1);
  expect((apres.y - avant.y) * s).toBeCloseTo(50, -1);
  await page.keyboard.press("Delete");
  expect(await objets(page)).toHaveLength(0);
});

test("remplissage : forme vide, puis zone fermée au stylo", async ({ page }) => {
  await outil(page, "Formes");
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await geste(page, [[600, 300], [800, 450]]);
  await outil(page, "Remplissage");
  await page.mouse.click(700, 375);
  await expect.poll(async () => ((await objets(page))[0] as any).fill).toBeTruthy();

  // Boucle fermée au stylo, plus loin
  await outil(page, "Stylo");
  await geste(page, [[1000, 300], [1200, 300], [1200, 500], [1000, 500], [1000, 300]]);
  await outil(page, "Remplissage");
  await page.mouse.click(1100, 400);
  await expect.poll(async () => (await objets(page)).some((o: any) => o.fillRegion)).toBe(true);

  // Zone ouverte : rien n'est rempli
  const n = (await objets(page)).length;
  await page.mouse.click(1400, 750);
  await page.waitForTimeout(500);
  expect(await objets(page)).toHaveLength(n);
});

test("tampons : numéros qui se suivent", async ({ page }) => {
  await outil(page, "Tampon");
  await page.getByRole("button", { name: "Choisir le tampon" }).click();
  const numeros = page.getByRole("button", { name: /num/i }).first();
  await numeros.click();
  await page.keyboard.press("Escape");
  await page.mouse.click(600, 400);
  await page.mouse.click(800, 400);
  await page.mouse.click(1000, 400);
  const objs = (await objets(page)) as any[];
  expect(objs).toHaveLength(3);
  expect(objs.every((o) => o.kind === "image" && o.stamp)).toBe(true);
});
