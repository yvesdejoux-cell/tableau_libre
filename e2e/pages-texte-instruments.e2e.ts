import { expect, test, type Page } from "@playwright/test";
import { geste, objets, ouvrir, outil, trait } from "./aides";

let erreurs: string[] = [];
test.beforeEach(async ({ page }) => {
  erreurs = await ouvrir(page);
});
test.afterEach(() => {
  expect(erreurs, "erreurs JavaScript dans la page").toEqual([]);
});

const board = (page: Page) => page.evaluate(() => (window as any).__tl.board.getState());
const widgets = (page: Page) => page.evaluate(() => (window as any).__tl.widgets.getState().widgets);
const vue = (page: Page) => page.evaluate(() => (window as any).__tl.view.getState());

test("texte : saisie au clavier, puis reprise et modification", async ({ page }) => {
  await outil(page, "Texte");
  await page.mouse.click(600, 400);
  const champ = page.getByRole("textbox", { name: "Texte" });
  await expect(champ).toBeFocused();
  await page.keyboard.type("Bonjour");
  await page.keyboard.press("Enter");
  await page.keyboard.type("la classe");
  await page.mouse.click(1200, 700); // toucher ailleurs termine l'édition
  let objs = (await objets(page)) as any[];
  expect(objs).toHaveLength(1);
  expect(objs[0]).toMatchObject({ kind: "text", text: "Bonjour\nla classe" });

  // Reprise : clic sur le texte avec l'outil Texte
  await page.mouse.click(620, 410);
  await expect(champ).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.type(" !");
  await page.mouse.click(1200, 700);
  objs = (await objets(page)) as any[];
  expect(objs).toHaveLength(1);
  expect(objs[0].text).toBe("Bonjour\nla classe !");
});

test("texte : couleur et gras sur quelques lettres seulement", async ({ page }) => {
  await outil(page, "Texte");
  await page.mouse.click(600, 400);
  await page.keyboard.type("Bonjour la classe");
  for (let i = 0; i < 6; i++) await page.keyboard.press("Shift+ArrowLeft"); // « classe »
  await page.getByRole("button", { name: "Couleur #ef4444" }).click();
  await page.keyboard.press("Control+b");
  await page.keyboard.press("End");
  await page.keyboard.type(" !");
  await page.mouse.click(1200, 700);
  const [o] = (await objets(page)) as any[];
  expect(o.text).toBe("Bonjour la classe !");
  expect(o.runs).toEqual([
    { text: "Bonjour la " },
    { text: "classe !", color: "#ef4444", bold: true }, // la suite tapée garde le style des lettres d'avant
  ]);
});

test("texte : clavier à l'écran et taille", async ({ page }) => {
  await outil(page, "Texte");
  await page.mouse.click(600, 400);
  await page.getByRole("button", { name: /^Taille de texte / }).last().click();
  await page.getByRole("button", { name: "Clavier" }).click();
  for (const t of ["a", "b", "c"]) await page.getByRole("button", { name: t, exact: true }).click();
  await page.mouse.click(1200, 750);
  const [o] = (await objets(page)) as any[];
  expect(o.text).toBe("abc");
  expect(o.fontSize).toBe((await board(page)).textSize);
});

test("texte vidé : la zone disparaît", async ({ page }) => {
  await outil(page, "Texte");
  await page.mouse.click(600, 400);
  await page.mouse.click(1200, 700);
  expect(await objets(page)).toHaveLength(0);
});

test("pages : ajouter, flèches, dupliquer, supprimer, fond", async ({ page }) => {
  await outil(page, "Stylo");
  await trait(page);
  await page.getByRole("button", { name: /^Pages / }).click();
  await page.getByRole("button", { name: "Nouvelle page" }).click();
  let b = await board(page);
  expect(b.pages).toHaveLength(2);
  expect(b.currentPageId).toBe(b.pages[1].id);
  expect(await objets(page)).toHaveLength(0);

  await page.getByRole("button", { name: "Seyès" }).click();
  expect((await board(page)).pages[1].background).toBe("seyes");

  // Fermer le panneau (Échap), puis flèches de page
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Page précédente" }).click();
  expect(await objets(page)).toHaveLength(1);
  await expect(page.getByRole("button", { name: "Page précédente" })).toBeDisabled();
  await page.getByRole("button", { name: "Page suivante" }).click();
  b = await board(page);
  expect(b.currentPageId).toBe(b.pages[1].id);

  await page.getByRole("button", { name: /^Pages / }).click();
  await page.getByRole("button", { name: "Dupliquer la page" }).first().click();
  expect((await board(page)).pages).toHaveLength(3);
  await page.getByRole("button", { name: "Supprimer la page" }).last().click();
  const confirmer = page.getByRole("button", { name: /^Supprimer$/ });
  if (await confirmer.isVisible().catch(() => false)) await confirmer.click();
  expect((await board(page)).pages).toHaveLength(2);
});

test("pages : un clic à côté du panneau le ferme sans dessiner", async ({ page }) => {
  await outil(page, "Stylo");
  await page.getByRole("button", { name: /^Pages / }).click();
  await expect(page.getByRole("button", { name: "Nouvelle page" })).toBeVisible();
  await geste(page, [[900, 500], [1000, 500]]);
  await expect(page.getByRole("button", { name: "Nouvelle page" })).toBeHidden();
  expect(await objets(page)).toHaveLength(0);
});

test("zoom : boutons, Ctrl+molette, molette seule sans effet", async ({ page }) => {
  const depart = await vue(page);
  await page.getByRole("button", { name: "Zoom avant" }).click();
  expect((await vue(page)).s).toBeGreaterThan(depart.s);
  await page.getByRole("button", { name: "Ajuster à l'écran" }).click();
  expect((await vue(page)).s).toBeCloseTo(depart.s);
  // Au dézoom maximal, la feuille entière reste ajustée
  await page.getByRole("button", { name: "Zoom arrière" }).click();
  expect((await vue(page)).s).toBeCloseTo(depart.s);

  await page.mouse.move(800, 450);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -300);
  await page.keyboard.up("Control");
  await expect.poll(async () => (await vue(page)).s).toBeGreaterThan(depart.s);
  const zoomee = await vue(page);
  await page.mouse.wheel(0, 300);
  await page.mouse.wheel(300, 0);
  await page.waitForTimeout(200);
  const apres = await vue(page);
  expect([apres.s, apres.x, apres.y]).toEqual([zoomee.s, zoomee.x, zoomee.y]);
});

test("outil Main : déplace la feuille zoomée", async ({ page }) => {
  await page.getByRole("button", { name: "Zoom avant" }).click();
  await page.getByRole("button", { name: "Zoom avant" }).click();
  const avant = await vue(page);
  await outil(page, "Déplacer la page");
  await geste(page, [[800, 450], [700, 400]]);
  const apres = await vue(page);
  expect(apres.x - avant.x).toBeCloseTo(-100, -1);
  expect(apres.y - avant.y).toBeCloseTo(-50, -1);
  expect(await objets(page)).toHaveLength(0);
});

for (const [nom, type, retirer] of [
  ["Règle", "ruler", "Retirer la règle"],
  ["Équerre", "square", "Retirer l'équerre"],
  ["Rapporteur", "protractor", "Retirer le rapporteur"],
  ["Compas", "compass", "Retirer le compas"],
  ["Rideau", "shade", "Retirer le rideau"],
  ["Projecteur", "spotlight", "Retirer le projecteur"],
] as const) {
  test(`instrument : ${nom}, affiché puis retiré`, async ({ page }) => {
    await outil(page, nom);
    expect((await widgets(page)).map((w: any) => w.type)).toEqual([type]);
    await page.getByRole("button", { name: retirer }).first().click();
    expect(await widgets(page)).toEqual([]);
    // Le bouton de la barre retire aussi l'instrument
    await outil(page, nom);
    await outil(page, nom);
    expect(await widgets(page)).toEqual([]);
  });
}

test("règle : un trait tremblé le long du bord devient droit", async ({ page }) => {
  await outil(page, "Règle");
  const [r] = await widgets(page);
  expect(r.rotation).toBe(0);
  await outil(page, "Stylo");
  const y = r.cy - 36 - 8; // juste au-dessus du bord haut
  await geste(page, [
    [r.cx - 150, y],
    [r.cx - 50, y - 6],
    [r.cx + 50, y + 4],
    [r.cx + 150, y - 3],
  ]);
  const [o] = (await objets(page)) as any[];
  const ys = o.points.filter((_: number, i: number) => i % 2 === 1);
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.5);
});

test("règle : se déplace en la faisant glisser", async ({ page }) => {
  await outil(page, "Règle");
  const [avant] = await widgets(page);
  await geste(page, [[avant.cx + 100, avant.cy], [avant.cx + 200, avant.cy + 80]]);
  const [apres] = await widgets(page);
  expect(apres.cx - avant.cx).toBeCloseTo(100, -1);
  expect(apres.cy - avant.cy).toBeCloseTo(80, -1);
  expect(await objets(page)).toHaveLength(0);
});

test("projecteur : le tableau reste utilisable dans le cercle", async ({ page }) => {
  await outil(page, "Projecteur");
  const [sp] = await widgets(page);
  await outil(page, "Stylo");
  await trait(page, sp.cy, sp.cx - sp.r / 3, sp.cx + sp.r / 3);
  expect(await objets(page)).toHaveLength(1);
  // Glisser dans la zone sombre déplace le cercle et ne dessine pas
  const x0 = sp.cx + sp.r + 60;
  await geste(page, [[x0, sp.cy], [x0 + 50, sp.cy]]);
  const [sp2] = await widgets(page);
  expect(sp2.cx - sp.cx).toBeCloseTo(50, -1);
  expect(await objets(page)).toHaveLength(1);
});
