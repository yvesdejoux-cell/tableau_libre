import { describe, expect, it } from "vitest";
import { barColor, formatTime, stepDuration } from "./Chronometer";

describe("affichage du chronomètre", () => {
  it("minutes et secondes, puis les heures", () => {
    expect(formatTime(0)).toBe("00:00");
    expect(formatTime(65_900)).toBe("01:05");
    expect(formatTime(3_725_000)).toBe("1:02:05");
  });

  it("un minuteur affiche la seconde entamée jusqu'au bout", () => {
    expect(formatTime(400, true)).toBe("00:01");
    expect(formatTime(60_000, true)).toBe("01:00");
  });
});

describe("réglage du minuteur", () => {
  it("les minutes vont de 0 à 99, les secondes tournent sans toucher aux minutes", () => {
    expect(stepDuration(5 * 60_000, "min", 1)).toBe(6 * 60_000);
    expect(stepDuration(99 * 60_000, "min", 1)).toBe(99 * 60_000);
    expect(stepDuration(60_000 + 59_000, "s", 1)).toBe(60_000);
    expect(stepDuration(60_000, "s", -1)).toBe(60_000 + 59_000);
  });

  it("jamais moins d'une seconde", () => {
    expect(stepDuration(30_000, "min", -1)).toBe(30_000);
    expect(stepDuration(1000, "s", -1)).toBe(1000);
    expect(stepDuration(60_000, "min", -1)).toBe(1000);
  });

  it("barre verte, orange sur le dernier quart, rouge les 10 dernières secondes", () => {
    expect(barColor(200_000, 300_000)).toBe("#16a34a");
    expect(barColor(70_000, 300_000)).toBe("#f59e0b");
    expect(barColor(9_000, 300_000)).toBe("#dc2626");
  });
});
