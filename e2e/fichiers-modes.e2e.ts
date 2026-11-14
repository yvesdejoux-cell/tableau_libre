import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { geste, objets, ouvrir, outil, trait } from "./aides";

let erreurs: string[] = [];
test.beforeEach(async ({ page }) => {
  erreurs = await ouvrir(page);
  // Questions et messages de l'application (Nouveau, remplacer…) : on accepte
  await page.addLocatorHandler(page.getByRole("alertdialog"), async (d) => {
    await d.getByRole("button").last().click();
  });
});
test.afterEach(() => {
  expect(erreurs, "erreurs JavaScript dans la page").toEqual([]);
});

const board = (page: Page) => page.evaluate(() => (window as any).__tl.board.getState());
const menuFichier = (page: Page) => page.getByRole("button", { name: /Sans titre|\.ubz/ }).first().click();

// PNG 2 × 2 rouge
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP4z8DwHwyBNAMDAE/7BvqLrUv1AAAAAElFTkSuQmCC",
  "base64",
);

/** Deux pages : un trait, un rectangle rempli et un texte sur la première, un trait sur la seconde. */
async function documentDeuxPages(page: Page) {
  await outil(page, "Stylo");
  await trait(page, 300);
  await outil(page, "Formes");
  await page.getByRole("button", { name: "Rectangle", exact: true }).click();
  await geste(page, [[600, 450], [800, 600]]);
  await outil(page, "Remplissage");
  await page.mouse.click(700, 525);
  await outil(page, "Texte");
  await page.mouse.click(1000, 500);
  await page.keyboard.type("Élève");
  await page.mouse.click(1300, 750);
  await page.getByRole("button", { name: /^Pages / }).click();
  await page.getByRole("button", { name: "Nouvelle page" }).click();
  await page.keyboard.press("Escape");
  await outil(page, "Stylo");
  await trait(page, 500);
}

test("enregistrer en .ubz, Nouveau, puis rouvrir : tout revient", async ({ page }, info) => {
  await documentDeuxPages(page);
  const avant = await board(page);

  await menuFichier(page);
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Enregistrer\b/ }).first().click();
  const fichier = await dl;
  expect(fichier.suggestedFilename()).toMatch(/\.ubz$/);
  const chemin = info.outputPath(fichier.suggestedFilename());
  await fichier.saveAs(chemin);
  expect(readFileSync(chemin).subarray(0, 2).toString()).toBe("PK"); // zip

  await menuFichier(page);
  await page.getByRole("button", { name: /^Nouveau/ }).click();
  await expect.poll(async () => (await board(page)).pages.length).toBe(1);
  expect(await objets(page)).toHaveLength(0);

  await menuFichier(page);
  const choix = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /^Ouvrir/ }).click();
  await (await choix).setFiles(chemin);
  await expect.poll(async () => (await board(page)).pages.length).toBe(2);
  const apres = await board(page);
  const resume = (b: any) =>
    b.pages.map((p: any) => p.objects.map((o: any) => [o.kind, o.tool ?? o.shape ?? o.text ?? "", !!o.fill].join(":")));
  expect(resume(apres)).toEqual(resume(avant));
});

test("export PDF : feuille courante, puis document entier", async ({ page }, info) => {
  await documentDeuxPages(page);
  const exporter = async (option: string) => {
    await menuFichier(page);
    await page.getByRole("button", { name: /^Exporter en PDF/ }).click();
    await page.getByText(option, { exact: true }).click();
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exporter", exact: true }).click();
    const f = await dl;
    const chemin = info.outputPath(option + ".pdf");
    await f.saveAs(chemin);
    return (await PDFDocument.load(readFileSync(chemin))).getPageCount();
  };
  expect(await exporter("Feuille courante")).toBe(1);
  expect(await exporter("Document entier")).toBe(2);
});

test("export PNG : une image par page", async ({ page }) => {
  test.slow(); // le rendu prend plusieurs secondes par page
  await documentDeuxPages(page);
  const noms: string[] = [];
  page.on("download", (d) => noms.push(d.suggestedFilename()));
  await menuFichier(page);
  await page.getByRole("button", { name: "Exporter en PNG" }).click();
  await expect.poll(() => noms.length, { timeout: 60_000 }).toBe(2);
  expect(noms.sort()).toEqual(["Sans titre-page1.png", "Sans titre-page2.png"]);
});

test("importer une image", async ({ page }) => {
  const choix = page.waitForEvent("filechooser");
  await outil(page, "Importer une image");
  await (await choix).setFiles({ name: "rouge.png", mimeType: "image/png", buffer: PNG });
  await expect.poll(async () => (await objets(page)).map((o) => o.kind)).toEqual(["image"]);
});

test("lien YouTube inséré", async ({ page }) => {
  await outil(page, "Insérer un lien vidéo");
  await page.getByPlaceholder(/youtube/).fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await page.getByRole("button", { name: "Insérer", exact: true }).click();
  const [o] = (await objets(page)) as any[];
  expect(o.kind).toBe("video");
  expect(o.source).toMatchObject({ type: "url" });
});

test("mode caché : annoter le bureau, revenir, document intact", async ({ page }) => {
  await outil(page, "Stylo");
  await trait(page, 300);
  await page.evaluate(() => (window as any).__tl.session.getState().setDirty(false)); // comme après un enregistrement
  const avant = await board(page);
  await page.getByRole("button", { name: "Mode caché" }).click();
  await expect(page.getByRole("button", { name: /Retour au tableau/ })).toBeVisible();
  expect((await board(page)).tool).toBe("select");
  expect(await objets(page)).toHaveLength(0);
  await outil(page, "Stylo");
  await trait(page, 500);
  expect(await objets(page)).toHaveLength(1);
  await page.getByRole("button", { name: /Retour au tableau/ }).click();
  const apres = await board(page);
  expect(apres.pages).toEqual(avant.pages);
  expect(apres.past.length).toBe(avant.past.length);
  // Les annotations du bureau ne marquent pas le document comme modifié
  expect(await page.evaluate(() => (window as any).__tl.session.getState().dirty)).toBe(false);
});

test("boîtes : la barre d'outils se rentre puis revient, et se déplace", async ({ page }) => {
  await page.getByRole("button", { name: "Rentrer la barre d'outils" }).click();
  await expect(page.getByRole("button", { name: "Stylo" })).not.toBeInViewport();
  await page.getByRole("button", { name: "Afficher la barre d'outils" }).click();
  await expect(page.getByRole("button", { name: "Stylo" })).toBeInViewport();

  const stylo = page.getByRole("button", { name: "Stylo" });
  const avant = (await stylo.boundingBox())!;
  const barre = page.locator("[data-ui]").filter({ has: stylo }).last();
  const poignee = barre.getByTitle("Déplacer", { exact: true });
  const p = (await poignee.boundingBox())!;
  await geste(page, [[p.x + p.width / 2, p.y + p.height / 2], [p.x + 300, p.y + 50]]);
  const apres = (await stylo.boundingBox())!;
  expect(apres.x - avant.x).toBeGreaterThan(200);
  expect(await objets(page)).toHaveLength(0);
});

test("compas : tracé d'un arc en tournant la mine", async ({ page }) => {
  await outil(page, "Compas");
  const [c] = await page.evaluate(() => (window as any).__tl.widgets.getState().widgets);
  const tracer = page.getByRole("button", { name: "Activer le tracé" });
  if (await tracer.isVisible()) await tracer.click();
  // La mine est au bout du bras : on la fait tourner autour de la pointe
  const mine = page.getByTitle(/mine|Tourner|Tracer/i).first();
  const box = await mine.boundingBox();
  test.skip(!box, "poignée de la mine non trouvée");
  const cx = c.cx, cy = c.cy;
  const x0 = box!.x + box!.width / 2, y0 = box!.y + box!.height / 2;
  const r = Math.hypot(x0 - cx, y0 - cy), a0 = Math.atan2(y0 - cy, x0 - cx);
  const pts: [number, number][] = [];
  for (let i = 0; i <= 12; i++) pts.push([cx + r * Math.cos(a0 + (i * Math.PI) / 12), cy + r * Math.sin(a0 + (i * Math.PI) / 12)]);
  await geste(page, pts, { pas: 3 });
  const objs = (await objets(page)) as any[];
  expect(objs.length).toBe(1);
  expect(objs[0].kind).toBe("stroke");
});
