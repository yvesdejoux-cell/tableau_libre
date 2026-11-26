import { describe, expect, it } from "vitest";
import type { TextObject } from "../types";
import { cleanRuns, layoutRich, rangeStyle, replaceRange, runsOf, scaleTextSizes, setZoneStyle, styleRange } from "./richText";

const zone = (extra: Partial<TextObject> = {}): TextObject => ({
  id: "t", kind: "text", x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0,
  text: "Bonjour le monde", w: 1000, fontSize: 40, color: "#111827", ...extra,
});

describe("styleRange / cleanRuns", () => {
  it("colore seulement les lettres choisies", () => {
    const o = zone();
    const { text, runs } = cleanRuns(o, styleRange(runsOf(o), 8, 10, { color: "#ef4444" }));
    expect(text).toBe("Bonjour le monde");
    expect(runs).toEqual([{ text: "Bonjour " }, { text: "le", color: "#ef4444" }, { text: " monde" }]);
  });

  it("revient à un seul style quand les écarts disparaissent", () => {
    const o = zone();
    const rouge = styleRange(runsOf(o), 0, 7, { color: "#ef4444" });
    const remis = styleRange(rouge, 0, 7, { color: "#111827" });
    expect(cleanRuns(o, remis)).toEqual({ text: "Bonjour le monde", runs: undefined });
  });

  it("fusionne les passages voisins de même style", () => {
    const o = zone();
    const a = styleRange(runsOf(o), 0, 3, { fontSize: 80 });
    const b = styleRange(a, 3, 7, { fontSize: 80 });
    expect(cleanRuns(o, b).runs).toEqual([{ text: "Bonjour", fontSize: 80 }, { text: " le monde" }]);
  });

  it("retire le gras d'un passage dans une zone en gras", () => {
    const o = zone({ bold: true });
    const { runs } = cleanRuns(o, styleRange(runsOf(o), 0, 7, { bold: false }));
    expect(runs?.[0]).toEqual({ text: "Bonjour", bold: false });
  });
});

describe("replaceRange", () => {
  const o = zone({ text: "ab", runs: [{ text: "a", color: "#ef4444" }, { text: "b" }] });

  it("donne au texte tapé le style du caractère qui précède", () => {
    expect(replaceRange(runsOf(o), 1, 1, "X")).toEqual([{ text: "a", color: "#ef4444" }, { text: "X", color: "#ef4444" }, { text: "b" }]);
  });

  it("prend le style du caractère suivant en tête de zone", () => {
    expect(replaceRange(runsOf(o), 0, 0, "X")[0]).toEqual({ text: "X", color: "#ef4444" });
  });

  it("efface une sélection à cheval sur deux styles", () => {
    expect(cleanRuns(o, replaceRange(runsOf(o), 0, 2, ""))).toEqual({ text: "", runs: undefined });
  });
});

describe("style de la zone et de la sélection", () => {
  it("indique ce qui est commun à la sélection", () => {
    const o = zone({ text: "ab", runs: [{ text: "a", fontSize: 80 }, { text: "b" }] });
    expect(rangeStyle(o, 0, 2).fontSize).toBeUndefined();
    expect(rangeStyle(o, 0, 2).color).toBe("#111827");
    expect(rangeStyle(o, 0, 1).fontSize).toBe(80);
  });

  it("une couleur pour toute la zone efface les couleurs des passages", () => {
    const o = zone({ text: "ab", runs: [{ text: "a", color: "#ef4444", fontSize: 80 }, { text: "b" }] });
    const p = setZoneStyle(o, "color", "#22c55e");
    expect(p.color).toBe("#22c55e");
    expect(p.runs).toEqual([{ text: "a", fontSize: 80 }, { text: "b" }]);
  });

  it("l'agrandissement par les coins agrandit aussi les passages", () => {
    const o = zone({ text: "ab", runs: [{ text: "a", fontSize: 80 }, { text: "b" }] });
    expect(scaleTextSizes(o, 2)).toEqual({ fontSize: 80, runs: [{ text: "a", fontSize: 160 }, { text: "b" }] });
  });
});

describe("layoutRich", () => {
  // Police de test : chaque caractère fait la moitié de la taille
  const measure = (t: string, font: string) => t.length * Number(/(\d+)px/.exec(font)![1]) * 0.5;

  it("coupe entre les mots et donne à chaque ligne la hauteur de son plus grand caractère", () => {
    const o = zone({ text: "aa bb cc", runs: [{ text: "aa " }, { text: "bb", fontSize: 80 }, { text: " cc" }], w: 140 });
    const { lines, height } = layoutRich(o, 140, measure);
    expect(lines.map((l) => l.frags.map((f) => f.text).join(""))).toEqual(["aa bb ", "cc"]);
    expect(lines[0].height).toBe(80 * 1.2);
    expect(lines[1].height).toBe(40 * 1.2);
    expect(height).toBe(120 * 1.2);
  });

  it("respecte les retours à la ligne, y compris les lignes vides", () => {
    const { lines } = layoutRich(zone({ text: "a\n\nb" }), 1000, measure);
    expect(lines).toHaveLength(3);
  });

  it("coupe un mot plus long que la zone", () => {
    const { lines } = layoutRich(zone({ text: "abcdefgh" }), 80, measure);
    expect(lines.map((l) => l.frags.map((f) => f.text).join(""))).toEqual(["abcd", "efgh"]);
  });
});
