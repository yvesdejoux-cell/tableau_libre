import { describe, expect, it } from "vitest";
import { floodRegion, hexToRgb, regionPixels } from "./floodFill";

/** Image w × h transparente avec un carré opaque (contour) de x0,y0 à x1,y1. */
function squareOutline(w: number, h: number, x0: number, y0: number, x1: number, y1: number, gap = false) {
  const data = new Uint8ClampedArray(w * h * 4);
  const set = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    data[i + 3] = 255;
  };
  for (let x = x0; x <= x1; x++) {
    set(x, y0);
    if (!(gap && x === x0 + 2)) set(x, y1);
  }
  for (let y = y0; y <= y1; y++) {
    set(x0, y);
    set(x1, y);
  }
  return data;
}

describe("floodRegion", () => {
  it("remplit l'intérieur d'un contour fermé, sans atteindre le bord", () => {
    const data = squareOutline(20, 20, 5, 5, 14, 14);
    const r = floodRegion(data, 20, 20, 10, 10)!;
    expect(r.transparentSeed).toBe(true);
    expect(r.touchesEdge).toBe(false);
    expect([r.minX, r.minY, r.maxX, r.maxY]).toEqual([6, 6, 13, 13]);
    expect(r.mask.reduce((a, b) => a + b, 0)).toBe(64);
  });

  it("signale une zone qui fuit par une ouverture", () => {
    const data = squareOutline(20, 20, 5, 5, 14, 14, true);
    expect(floodRegion(data, 20, 20, 10, 10)!.touchesEdge).toBe(true);
  });

  it("recolore une zone déjà remplie (pixel opaque cliqué)", () => {
    const data = new Uint8ClampedArray(10 * 10 * 4);
    for (let i = 0; i < 100; i++) {
      data[i * 4] = 200;
      data[i * 4 + 3] = 255;
    }
    const r = floodRegion(data, 10, 10, 3, 3)!;
    expect(r.transparentSeed).toBe(false);
    expect(r.mask.every((m) => m === 1)).toBe(true);
  });

  it("refuse un clic hors de l'image", () => {
    expect(floodRegion(new Uint8ClampedArray(16), 2, 2, 5, 0)).toBeNull();
  });
});

describe("regionPixels", () => {
  it("élargit la zone et la colore", () => {
    const data = squareOutline(20, 20, 5, 5, 14, 14);
    const r = floodRegion(data, 20, 20, 10, 10)!;
    const out = regionPixels(r, 20, 20, [255, 0, 0], 2);
    expect([out.x, out.y, out.w, out.h]).toEqual([4, 4, 12, 12]);
    const center = ((6 * out.w + 6) * 4);
    expect([...out.pixels.slice(center, center + 4)]).toEqual([255, 0, 0, 255]);
  });
});

describe("hexToRgb", () => {
  it("lit les couleurs courtes et longues", () => {
    expect(hexToRgb("#3b82f6")).toEqual([59, 130, 246]);
    expect(hexToRgb("#fff")).toEqual([255, 255, 255]);
  });
});
