/** Motif de la surprise cachée : 3 touchers rapides, une pause, 3 touchers rapides, au même endroit. */

export type Tap = { x: number; y: number; t: number };

const FAST = 400; // ms au plus entre deux touchers rapides
const PAUSE_MIN = 500; // pause entre les deux séries
const PAUSE_MAX = 2000;

/** Les touchers forment-ils le début du motif ? */
function fits(taps: Tap[], tolerance: number) {
  const near = taps.every((p) => Math.hypot(p.x - taps[0].x, p.y - taps[0].y) <= tolerance);
  return (
    near &&
    taps.slice(1).every((p, i) => {
      const gap = p.t - taps[i].t;
      return i === 2 ? gap >= PAUSE_MIN && gap <= PAUSE_MAX : gap < FAST;
    })
  );
}

/**
 * Ajoute un toucher à la série en cours. Si elle ne suit plus le motif, on garde la plus longue fin qui le
 * suit encore : 4 touchers rapides puis une pause valent bien « 3 rapides, une pause ».
 */
export function nextTaps(prev: Tap[], tap: Tap, tolerance: number): Tap[] {
  const taps = [...prev, tap];
  for (let k = 0; k < taps.length; k++) {
    const rest = taps.slice(k);
    if (fits(rest, tolerance)) return rest;
  }
  return [tap];
}

export const isUnicornCode = (taps: Tap[]) => taps.length === 6;
