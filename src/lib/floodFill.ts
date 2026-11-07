/**
 * Remplissage « pot de peinture » sur le rendu des objets d'une page (sans le fond) :
 * la zone remplie est l'ensemble des pixels voisins de même couleur que le pixel cliqué.
 */

export interface FillRegion {
  mask: Uint8Array; // 1 = pixel rempli, sur toute l'image
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  touchesEdge: boolean; // la zone atteint le bord de la page : elle n'est pas fermée
  transparentSeed: boolean; // clic dans un vide (pas sur un remplissage existant)
}

// Un pixel est « vide » sous cette opacité : les bords adoucis des traits restent des frontières,
// ce qui ferme les petits interstices d'un tracé en diagonale.
const EMPTY_ALPHA = 80;
const COLOR_TOLERANCE = 48;

export function floodRegion(data: Uint8ClampedArray, w: number, h: number, sx: number, sy: number): FillRegion | null {
  sx = Math.floor(sx);
  sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return null;

  const i0 = (sy * w + sx) * 4;
  const transparentSeed = data[i0 + 3] < EMPTY_ALPHA;
  const [r0, g0, b0] = [data[i0], data[i0 + 1], data[i0 + 2]];
  const like = (p: number) => {
    const i = p * 4;
    if (transparentSeed) return data[i + 3] < EMPTY_ALPHA;
    return (
      data[i + 3] >= EMPTY_ALPHA &&
      Math.abs(data[i] - r0) <= COLOR_TOLERANCE &&
      Math.abs(data[i + 1] - g0) <= COLOR_TOLERANCE &&
      Math.abs(data[i + 2] - b0) <= COLOR_TOLERANCE
    );
  };

  const mask = new Uint8Array(w * h);
  let minX = sx, maxX = sx, minY = sy, maxY = sy;
  const stack = [sy * w + sx];
  mask[sy * w + sx] = 1;

  // Remplissage par lignes : chaque pile reçoit les débuts de segments des lignes voisines
  while (stack.length) {
    const p = stack.pop()!;
    const y = (p / w) | 0;
    let x = p - y * w;
    let l = x;
    while (l > 0 && !mask[y * w + l - 1] && like(y * w + l - 1)) mask[y * w + --l] = 1;
    let r = x;
    while (r < w - 1 && !mask[y * w + r + 1] && like(y * w + r + 1)) mask[y * w + ++r] = 1;
    if (l < minX) minX = l;
    if (r > maxX) maxX = r;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    for (const ny of [y - 1, y + 1]) {
      if (ny < 0 || ny >= h) continue;
      let inRun = false;
      for (x = l; x <= r; x++) {
        const q = ny * w + x;
        const ok = !mask[q] && like(q);
        if (ok && !inRun) {
          mask[q] = 1;
          stack.push(q);
        }
        inRun = ok;
      }
    }
  }

  const touchesEdge = minX === 0 || minY === 0 || maxX === w - 1 || maxY === h - 1;
  return { mask, minX, minY, maxX, maxY, touchesEdge, transparentSeed };
}

/**
 * Image de la zone, élargie de `grow` pixels pour passer sous le bord adouci des traits.
 * Renvoie les pixels RGBA de son cadre et la position de ce cadre.
 */
export function regionPixels(region: FillRegion, w: number, h: number, rgb: [number, number, number], grow = 2) {
  const x0 = Math.max(0, region.minX - grow);
  const y0 = Math.max(0, region.minY - grow);
  const x1 = Math.min(w - 1, region.maxX + grow);
  const y1 = Math.min(h - 1, region.maxY + grow);
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const out = new Uint8ClampedArray(bw * bh * 4);
  const { mask } = region;

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let hit = false;
      for (let dy = -grow; dy <= grow && !hit; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -grow; dx <= grow; dx++) {
          const xx = x + dx;
          if (xx >= 0 && xx < w && mask[yy * w + xx] && dx * dx + dy * dy <= grow * grow) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) continue;
      const i = ((y - y0) * bw + (x - x0)) * 4;
      out[i] = rgb[0];
      out[i + 1] = rgb[1];
      out[i + 2] = rgb[2];
      out[i + 3] = 255;
    }
  }
  return { pixels: out, x: x0, y: y0, w: bw, h: bh };
}

/** Couleur CSS (#rgb, #rrggbb) en composantes. */
export function hexToRgb(color: string): [number, number, number] {
  let hex = color.trim().replace(/^#/, "");
  if (hex.length === 3) hex = [...hex].map((c) => c + c).join("");
  const n = parseInt(hex.slice(0, 6), 16);
  return Number.isNaN(n) ? [0, 0, 0] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
