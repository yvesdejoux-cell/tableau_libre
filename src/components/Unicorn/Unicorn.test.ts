import { describe, expect, it } from "vitest";
import { isUnicornCode, nextTaps, type Tap } from "./unicornCode";

/** Touchers aux instants donnés (ms), au même endroit sauf indication. */
function play(times: number[], at: (i: number) => { x: number; y: number } = () => ({ x: 100, y: 100 })) {
  let taps: Tap[] = [];
  times.forEach((t, i) => (taps = nextTaps(taps, { ...at(i), t }, 30)));
  return taps;
}

describe("combinaison de la licorne", () => {
  it("3 rapides, une pause, 3 rapides au même endroit", () => {
    expect(isUnicornCode(play([0, 200, 400, 1400, 1600, 1800]))).toBe(true);
  });

  it("refuse une pause trop courte ou trop longue", () => {
    expect(isUnicornCode(play([0, 200, 400, 850, 1050, 1250]))).toBe(false);
    expect(isUnicornCode(play([0, 200, 400, 2500, 2700, 2900]))).toBe(false);
  });

  it("refuse des touchers trop lents dans une série", () => {
    expect(isUnicornCode(play([0, 200, 700, 1700, 1900, 2100]))).toBe(false);
  });

  it("refuse des touchers à des endroits différents", () => {
    expect(isUnicornCode(play([0, 200, 400, 1400, 1600, 1800], (i) => ({ x: 100 + i * 20, y: 100 })))).toBe(false);
  });

  it("une série ratée garde la plus longue fin qui suit le motif", () => {
    expect(play([0, 200, 400, 600]).map((t) => t.t)).toEqual([200, 400, 600]);
    expect(isUnicornCode(play([0, 200, 400, 600, 1600, 1800, 2000]))).toBe(true); // 4 rapides au début
  });
});
