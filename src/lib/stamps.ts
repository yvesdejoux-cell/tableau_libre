/**
 * Tampons : petits dessins aux couleurs fixes, posés d'un clic.
 * Dessinés ici en SVG (viewBox 100 × 100) plutôt qu'avec des émojis, dont l'aspect change d'un système
 * à l'autre. Une fois posé, un tampon est une image PNG : il s'enregistre et s'exporte comme une image.
 */

export type StampId =
  | "check" | "cross" | "star" | "heart" | "question" | "exclamation"
  | "happy" | "neutral" | "sad" | "thumbUp" | "thumbDown" | "medal"
  | "arrow" | "number" | "letter" | "idea" | "warning" | "target";

const FONT = "font-family='Arial, Helvetica, sans-serif' font-weight='700' text-anchor='middle'";

const disc = (fill: string, label: string, size = 62) =>
  `<circle cx='50' cy='50' r='44' fill='${fill}' stroke='#ffffff' stroke-width='4'/>` +
  `<text x='50' y='${50 + size * 0.36}' font-size='${size}' fill='#ffffff' ${FONT}>${label}</text>`;

const face = (mouth: string) =>
  `<circle cx='50' cy='50' r='44' fill='#facc15' stroke='#ca8a04' stroke-width='4'/>` +
  `<ellipse cx='35' cy='40' rx='5' ry='7' fill='#422006'/><ellipse cx='65' cy='40' rx='5' ry='7' fill='#422006'/>` +
  `<path d='${mouth}' fill='none' stroke='#422006' stroke-width='6' stroke-linecap='round'/>`;

const thumb =
  `<rect x='14' y='44' width='18' height='44' rx='4' fill='#3b82f6' stroke='#1e40af' stroke-width='3'/>` +
  `<path d='M34 46 L48 46 L54 16 C55 10 66 10 66 20 L64 42 L80 42 C88 42 90 50 86 56 C90 60 89 67 84 70 C87 74 85 81 79 83 C81 88 77 92 72 92 L34 92 Z' fill='#fcd34d' stroke='#b45309' stroke-width='3.5' stroke-linejoin='round'/>` +
  `<path d='M66 56 H84 M66 70 H82 M66 83 H76' stroke='#b45309' stroke-width='3' stroke-linecap='round'/>`;

const STAR = "M50 6 L62 37 L95 38 L69 58 L78 91 L50 72 L22 91 L31 58 L5 38 L38 37 Z";

const BODY: Record<Exclude<StampId, "number" | "letter">, string> = {
  check: `<path d='M14 54 L40 80 L88 22' fill='none' stroke='#16a34a' stroke-width='16' stroke-linecap='round' stroke-linejoin='round'/>`,
  cross: `<path d='M20 20 L80 80 M80 20 L20 80' stroke='#dc2626' stroke-width='16' stroke-linecap='round'/>`,
  star: `<path d='${STAR}' fill='#facc15' stroke='#ea580c' stroke-width='4' stroke-linejoin='round'/>`,
  heart: `<path d='M50 88 C20 66 6 50 6 32 C6 17 18 8 30 8 C40 8 46 14 50 22 C54 14 60 8 70 8 C82 8 94 17 94 32 C94 50 80 66 50 88 Z' fill='#ef4444' stroke='#b91c1c' stroke-width='4'/>`,
  question: disc("#2563eb", "?", 64),
  exclamation: disc("#f97316", "!", 64),
  happy: face("M30 60 Q50 80 70 60"),
  neutral: face("M32 66 L68 66"),
  sad: face("M30 74 Q50 56 70 74"),
  thumbUp: thumb,
  thumbDown: `<g transform='rotate(180 50 50)'>${thumb}</g>`,
  medal:
    `<path d='M30 4 L46 44 L36 50 L18 10 Z' fill='#2563eb'/><path d='M70 4 L54 44 L64 50 L82 10 Z' fill='#dc2626'/>` +
    `<circle cx='50' cy='64' r='30' fill='#facc15' stroke='#ca8a04' stroke-width='4'/>` +
    `<path d='${STAR}' transform='translate(32 46) scale(0.36)' fill='#ca8a04'/>`,
  arrow: `<path d='M6 38 H58 V16 L94 50 L58 84 V62 H6 Z' fill='#2563eb' stroke='#1e40af' stroke-width='4' stroke-linejoin='round'/>`,
  idea:
    `<path d='M50 8 C30 8 18 24 18 40 C18 52 25 60 32 67 L34 74 H66 L68 67 C75 60 82 52 82 40 C82 24 70 8 50 8 Z' fill='#fde047' stroke='#ca8a04' stroke-width='4'/>` +
    `<rect x='35' y='76' width='30' height='8' rx='3' fill='#64748b'/><rect x='38' y='86' width='24' height='8' rx='4' fill='#64748b'/>` +
    `<path d='M42 52 L50 40 L58 52' fill='none' stroke='#ca8a04' stroke-width='3'/>`,
  warning:
    `<path d='M50 8 L94 88 H6 Z' fill='#facc15' stroke='#1f2937' stroke-width='6' stroke-linejoin='round'/>` +
    `<text x='50' y='80' font-size='50' fill='#1f2937' ${FONT}>!</text>`,
  target:
    `<circle cx='50' cy='50' r='44' fill='#dc2626'/><circle cx='50' cy='50' r='33' fill='#ffffff'/>` +
    `<circle cx='50' cy='50' r='22' fill='#dc2626'/><circle cx='50' cy='50' r='11' fill='#ffffff'/><circle cx='50' cy='50' r='5' fill='#dc2626'/>`,
};

export const STAMPS: { id: StampId; label: string }[] = [
  { id: "check", label: "Coche" },
  { id: "cross", label: "Croix" },
  { id: "star", label: "Étoile" },
  { id: "heart", label: "Cœur" },
  { id: "question", label: "Point d'interrogation" },
  { id: "exclamation", label: "Point d'exclamation" },
  { id: "happy", label: "Visage content" },
  { id: "neutral", label: "Visage neutre" },
  { id: "sad", label: "Visage triste" },
  { id: "thumbUp", label: "Pouce levé" },
  { id: "thumbDown", label: "Pouce baissé" },
  { id: "medal", label: "Médaille" },
  { id: "arrow", label: "Flèche" },
  { id: "number", label: "Numéros 1, 2, 3…" },
  { id: "letter", label: "Lettres A, B, C…" },
  { id: "idea", label: "Idée" },
  { id: "warning", label: "Attention" },
  { id: "target", label: "Cible" },
];

/** Tailles proposées (côté du tampon, en pixels de page). */
export const STAMP_SIZES = [80, 130, 200];
export const DEFAULT_STAMP_SIZE = 130;

/** Étiquette du n-ième tampon numéroté ou lettré (n à partir de 1). */
export function counterLabel(id: "number" | "letter", n: number): string {
  if (id === "number") return String(n);
  return String.fromCharCode(65 + ((n - 1) % 26));
}

/** SVG complet d'un tampon ; `n` = rang pour les numéros et les lettres. */
export function stampSvg(id: StampId, n = 1): string {
  let body: string;
  if (id === "number" || id === "letter") {
    const label = counterLabel(id, n);
    body = disc(id === "number" ? "#0891b2" : "#7c3aed", label, label.length > 2 ? 40 : label.length > 1 ? 50 : 60);
  } else body = BODY[id];
  return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' width='100' height='100'>${body}</svg>`;
}

export const stampUrl = (id: StampId, n = 1) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stampSvg(id, n))}`;

/** Image PNG du tampon (côté `px` pixels), pour la poser sur la page. */
export function stampPng(id: StampId, n: number, px = 400): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = px;
      c.getContext("2d")!.drawImage(img, 0, 0, px, px);
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("Tampon illisible"));
    img.src = stampUrl(id, n);
  });
}
