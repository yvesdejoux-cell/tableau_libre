import type { CSSProperties } from "react";
import type { TextObject, TextRun } from "../types";
import { TEXT_LINE_HEIGHT, clampFontSize, textFont } from "./text";

/**
 * Texte à plusieurs styles. Une zone garde son style d'ensemble (couleur, taille, police…) ; ses `runs`
 * ne portent que les écarts à ce style, passage par passage. Sans écart, `runs` est absent : une zone
 * d'un seul style s'enregistre et s'affiche exactement comme avant.
 */

export type RunStyle = Omit<TextRun, "text">;
export const STYLE_KEYS = ["color", "fontSize", "font", "bold", "italic", "underline"] as const;
export type StyleKey = (typeof STYLE_KEYS)[number];

/** Style complet d'un caractère : celui de la zone, corrigé par celui de son passage. */
export interface Resolved {
  color: string;
  fontSize: number;
  font: string | undefined;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export const runsOf = (o: Pick<TextObject, "text" | "runs">): TextRun[] => (o.runs?.length ? o.runs : [{ text: o.text }]);

export function resolve(o: TextObject, r: RunStyle = {}): Resolved {
  return {
    color: r.color ?? o.color,
    fontSize: r.fontSize ?? o.fontSize,
    font: r.font !== undefined ? r.font || undefined : o.font,
    bold: r.bold ?? !!o.bold,
    italic: r.italic ?? !!o.italic,
    underline: r.underline ?? !!o.underline,
  };
}

const styleOf = (r: TextRun): RunStyle => {
  const s: RunStyle = {};
  for (const k of STYLE_KEYS) if (r[k] !== undefined) (s as Record<string, unknown>)[k] = r[k];
  return s;
};
const sameStyle = (a: TextRun, b: TextRun) => STYLE_KEYS.every((k) => a[k] === b[k]);

/** Coupe le passage qui contient la position `at`, pour qu'une limite tombe pile dessus. */
function splitAt(runs: TextRun[], at: number): TextRun[] {
  const out: TextRun[] = [];
  let pos = 0;
  for (const r of runs) {
    const end = pos + r.text.length;
    if (at > pos && at < end) {
      out.push({ ...r, text: r.text.slice(0, at - pos) }, { ...r, text: r.text.slice(at - pos) });
    } else out.push(r);
    pos = end;
  }
  return out;
}

/**
 * Remet les passages au propre pour la zone `o` : écarts égaux au style de la zone retirés,
 * passages vides supprimés, voisins de même style fusionnés. Renvoie le texte et les passages à enregistrer.
 */
export function cleanRuns(o: TextObject, runs: TextRun[]): Pick<TextObject, "text" | "runs"> {
  const zone = resolve(o);
  const merged: TextRun[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const c: TextRun = { text: r.text };
    const res = resolve(o, r);
    for (const k of STYLE_KEYS) {
      if (r[k] === undefined || res[k] === zone[k]) continue;
      (c as unknown as Record<string, unknown>)[k] = k === "font" ? res.font ?? "" : res[k];
    }
    const last = merged[merged.length - 1];
    if (last && sameStyle(last, c)) last.text += c.text;
    else merged.push(c);
  }
  const text = merged.map((r) => r.text).join("");
  const styled = merged.some((r) => STYLE_KEYS.some((k) => r[k] !== undefined));
  return { text, runs: styled ? merged : undefined };
}

/** Applique `patch` aux caractères de `start` à `end`. */
export function styleRange(runs: TextRun[], start: number, end: number, patch: RunStyle): TextRun[] {
  if (end <= start) return runs;
  let pos = 0;
  return splitAt(splitAt(runs, start), end).map((r) => {
    const a = pos;
    pos += r.text.length;
    return a >= start && pos <= end ? { ...r, ...patch } : r;
  });
}

/** Remplace les caractères de `start` à `end` par `str`, au style du caractère qui précède (le suivant en tête). */
export function replaceRange(runs: TextRun[], start: number, end: number, str: string): TextRun[] {
  const parts = splitAt(splitAt(runs, start), end);
  let pos = 0;
  let before: TextRun | undefined;
  let after: TextRun | undefined;
  const kept: TextRun[] = [];
  let insertAt = -1;
  for (const r of parts) {
    const a = pos;
    pos += r.text.length;
    if (pos <= start) {
      kept.push(r);
      if (r.text) before = r;
    } else if (a >= end) {
      if (insertAt < 0) insertAt = kept.length;
      if (!after && r.text) after = r;
      kept.push(r);
    }
  }
  if (insertAt < 0) insertAt = kept.length;
  if (!str) return kept;
  const model = before ?? after;
  kept.splice(insertAt, 0, { ...(model ? styleOf(model) : {}), text: str });
  return kept;
}

/** Style commun aux caractères de `start` à `end` : une propriété qui varie est absente du résultat. */
export function rangeStyle(o: TextObject, start: number, end: number): Partial<Resolved> {
  let pos = 0;
  let common: Partial<Resolved> | null = null;
  for (const r of runsOf(o)) {
    const a = pos;
    pos += r.text.length;
    if (pos <= start || a >= end) continue;
    const res = resolve(o, r);
    if (!common) common = { ...res };
    else for (const k of STYLE_KEYS) if (k in common && common[k] !== res[k]) delete common[k];
  }
  return common ?? resolve(o);
}

/** Change le style de toute la zone : les passages perdent leur propre valeur pour cette propriété. */
export function setZoneStyle<K extends StyleKey>(o: TextObject, key: K, value: TextObject[K]): Partial<TextObject> {
  const runs = o.runs?.map((r) => {
    const { [key]: _, ...rest } = r;
    return rest as TextRun;
  });
  const next = { ...o, [key]: value } as TextObject;
  const patch: Partial<TextObject> = { [key]: value, ...cleanRuns(next, runs ?? runsOf(o)) };
  // false sur la zone : propriété absente, comme dans les fichiers
  if ((key === "bold" || key === "italic" || key === "underline") && !value) patch[key] = undefined;
  return patch;
}

/** Agrandissement par les coins : toutes les tailles suivent. */
export function scaleTextSizes(o: TextObject, k: number): Partial<TextObject> {
  return {
    fontSize: clampFontSize(o.fontSize * k),
    ...(o.runs ? { runs: o.runs.map((r) => (r.fontSize ? { ...r, fontSize: clampFontSize(r.fontSize * k) } : r)) } : {}),
  };
}

/** Plus grande taille de caractère de la zone. */
export const maxFontSize = (o: TextObject) => Math.max(o.fontSize, ...(o.runs ?? []).map((r) => r.fontSize ?? 0));

// --- Affichage HTML (champ de saisie, vignettes)

/** Style CSS d'un passage, ses tailles multipliées par `scale` (échelle d'affichage). */
export function runCss(o: TextObject, r: RunStyle, scale: number): CSSProperties {
  const s = resolve(o, r);
  return {
    color: s.color,
    fontSize: s.fontSize * scale,
    fontFamily: textFont(s.font),
    fontWeight: s.bold ? 700 : 400,
    fontStyle: s.italic ? "italic" : "normal",
    textDecoration: s.underline ? "underline" : "none",
  };
}

// --- Mise en page sur un canvas (tableau, exports)

export const canvasFont = (s: Resolved) =>
  `${s.italic ? "italic " : ""}${s.bold ? "bold " : ""}${s.fontSize}px ${textFont(s.font)}`;

export interface LaidFrag {
  text: string;
  x: number;
  width: number;
  style: Resolved;
}
export interface LaidLine {
  frags: LaidFrag[];
  width: number; // sans les espaces de fin
  top: number;
  height: number;
  baseline: number; // depuis le haut de la zone
}

/**
 * Coupe le texte en lignes de largeur `width`, comme le champ de saisie : retour à la ligne entre les mots,
 * un mot trop long coupé où il faut. Chaque ligne prend la hauteur de son plus grand caractère.
 * `measure` donne la largeur d'un texte dans une police CSS (un canvas, ou une fonction de test).
 */
export function layoutRich(o: TextObject, width: number, measure: (text: string, font: string) => number): { lines: LaidLine[]; height: number } {
  type Line = { frags: LaidFrag[]; x: number; size: number; soft: boolean };
  const lines: Line[] = [];
  let line: Line = { frags: [], x: 0, size: 0, soft: false };
  const push = (text: string, style: Resolved, w: number) => {
    const last = line.frags[line.frags.length - 1];
    if (last && last.style === style) {
      last.text += text;
      last.width += w;
    } else line.frags.push({ text, x: line.x, width: w, style });
    line.x += w;
    line.size = Math.max(line.size, style.fontSize);
  };
  const breakLine = (soft: boolean, nextSize: number) => {
    lines.push(line);
    line = { frags: [], x: 0, size: soft ? 0 : nextSize, soft };
  };
  const hasInk = () => line.frags.some((f) => f.text.trim());

  for (const r of runsOf(o)) {
    const style = resolve(o, r);
    const font = canvasFont(style);
    line.size = Math.max(line.size, line.frags.length ? 0 : style.fontSize);
    for (const tok of r.text.match(/\n|[^\S\n]+|[^\s]+/g) ?? []) {
      if (tok === "\n") {
        line.size = Math.max(line.size, style.fontSize);
        breakLine(false, style.fontSize);
        continue;
      }
      const w = measure(tok, font);
      if (!tok.trim()) {
        if (line.soft && !line.frags.length) continue; // pas d'espace en tête d'une ligne coupée
        push(tok, style, w);
        continue;
      }
      if (line.x + w > width && hasInk()) breakLine(true, style.fontSize);
      if (w <= width) {
        push(tok, style, w);
        continue;
      }
      // Mot plus long que la zone : coupé lettre par lettre
      let chunk = "";
      for (const ch of tok) {
        const cw = measure(chunk + ch, font);
        if (line.x + cw > width && (chunk || hasInk())) {
          if (chunk) push(chunk, style, measure(chunk, font));
          breakLine(true, style.fontSize);
          chunk = ch;
        } else chunk += ch;
      }
      if (chunk) push(chunk, style, measure(chunk, font));
    }
  }
  lines.push(line);

  let top = 0;
  const laid: LaidLine[] = lines.map((l) => {
    const size = l.size || o.fontSize;
    const height = size * TEXT_LINE_HEIGHT;
    // Largeur sans les espaces de fin (centrage, alignement à droite)
    let end = l.frags.length;
    while (end > 0 && !l.frags[end - 1].text.trim()) end--;
    const last = l.frags[end - 1];
    const trail = last ? last.text.length - last.text.trimEnd().length : 0;
    const w = last ? last.x + last.width - (trail ? measure(last.text.slice(-trail), canvasFont(last.style)) : 0) : 0;
    const out = { frags: l.frags, width: w, top, height, baseline: top + height / 2 + size * 0.35 };
    top += height;
    return out;
  });
  return { lines: laid, height: top };
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** Mesure avec un canvas hors écran (le navigateur). */
export function canvasMeasure(text: string, font: string): number {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 10;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

/** Hauteur affichée d'une zone à plusieurs styles. */
export const richHeight = (o: TextObject, width = o.w) => layoutRich(o, width, canvasMeasure).height;

/** Dessine la zone (repère : coin haut-gauche de la zone). */
export function drawRich(ctx: CanvasRenderingContext2D, o: TextObject, width = o.w) {
  const { lines } = layoutRich(o, width, (t, f) => {
    ctx.font = f;
    return ctx.measureText(t).width;
  });
  ctx.textBaseline = "alphabetic";
  for (const l of lines) {
    const dx = o.align === "center" ? (width - l.width) / 2 : o.align === "right" ? width - l.width : 0;
    for (const f of l.frags) {
      ctx.font = canvasFont(f.style);
      ctx.fillStyle = f.style.color;
      ctx.fillText(f.text, dx + f.x, l.baseline);
      if (f.style.underline && f.text.trim()) {
        const t = Math.max(1, f.style.fontSize / 16);
        ctx.fillRect(dx + f.x, l.baseline + f.style.fontSize * 0.1, f.width, t);
      }
    }
  }
}
