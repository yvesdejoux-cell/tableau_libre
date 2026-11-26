import { create } from "zustand";
import { nanoid } from "nanoid";
import { baseWidths } from "../lib/defaults";
import { DEFAULT_TEXT_SIZE } from "../lib/text";
import { DEFAULT_STAMP_SIZE, type StampId } from "../lib/stamps";
import type { BackgroundType, BoardObject, EraserMode, HighlighterMode, Page, ShapeObject, TextObject, Tool, WidthKey } from "../types";
import { fitView } from "../lib/view";
import { cleanRuns, rangeStyle, runsOf, setZoneStyle, styleRange, type RunStyle, type StyleKey } from "../lib/richText";
import { useWidgetStore } from "./useWidgetStore";

const MAX_HISTORY = 50;

interface Snapshot {
  pages: Page[];
  currentPageId: string;
}

interface BoardState extends Snapshot {
  past: Snapshot[];
  future: Snapshot[];

  tool: Tool;
  eraserMode: EraserMode;
  highlighterMode: HighlighterMode;
  color: string;
  baseWidths: Record<WidthKey, number>; // épaisseur « normale » : sert de base aux préréglages
  widths: Record<WidthKey, number>;
  selectedId: string | null;
  textSize: number;
  textFont: string | undefined; // absent : police par défaut
  stamp: StampId;
  stampSize: number;

  // Édition de texte : le contenu est écrit dans la page au fil de la frappe (enregistrement et
  // récupération le voient), et toute l'édition ne compte que pour un point d'historique.
  editingId: string | null;
  editBase: Snapshot | null; // état d'avant l'édition
  textSel: { start: number; end: number } | null; // caractères sélectionnés dans la zone en cours d'édition

  // Vidéo dont les commandes reçoivent les clics (le tableau les laisse alors passer)
  interactingId: string | null;

  setInteracting: (id: string | null) => void;
  setTool: (t: Tool) => void;
  setEraserMode: (m: EraserMode) => void;
  setHighlighterMode: (m: HighlighterMode) => void;
  setColor: (c: string) => void;
  setWidth: (key: WidthKey, w: number) => void;
  applyDefaultWidths: () => void;
  setTextSize: (n: number) => void;
  setTextFont: (font: string | undefined) => void;
  /** Gras, italique, souligné : sur la sélection, ou toute la zone sans sélection. */
  toggleTextStyle: (key: "bold" | "italic" | "underline") => void;
  setTextSel: (sel: { start: number; end: number } | null) => void;
  setStamp: (id: StampId) => void;
  setStampSize: (n: number) => void;
  select: (id: string | null) => void;

  startNewText: (o: TextObject) => void;
  startEditText: (id: string) => void;
  patchEditedText: (patch: Partial<TextObject>) => void;
  endTextEdit: () => void;

  checkpoint: () => void;
  addObject: (o: BoardObject) => void;
  /** Ajoute `o` à la position `index` (ordre d'affichage), en remplaçant éventuellement l'objet `replaceId`. */
  insertObject: (o: BoardObject, index: number, replaceId?: string) => void;
  removeObject: (id: string, record?: boolean) => void;
  updateObject: (id: string, patch: Partial<BoardObject>) => void;
  /** Copie de l'objet, légèrement décalée, posée au premier plan ; l'original ne bouge pas et reste sélectionné
   *  (la barre de l'objet reste ainsi sous le doigt pour dupliquer encore). */
  duplicateObject: (id: string) => void;
  toggleLock: (id: string) => void;
  /** Presse-papiers interne (Ctrl+C / Ctrl+V) : l'objet copié, collable sur n'importe quelle page. */
  copyObject: (id: string) => boolean;
  pasteObject: () => boolean;
  /** Efface la page, sauf les objets verrouillés. */
  clear: () => void;

  addPage: () => void;
  duplicatePage: (id: string) => void;
  selectPage: (id: string) => void;
  removePage: (id: string) => void;
  reorderPages: (from: number, to: number) => void;
  setBackground: (bg: BackgroundType) => void;
  /** Passe une page en double hauteur, ou la ramène en hauteur simple (annulable). */
  setPageTall: (id: string, tall: boolean) => void;

  loadSession: (pages: Page[], currentPageId: string) => void;
  /** Remet un état mémorisé (pages et historique), comme si ce qui a suivi n'avait pas eu lieu. */
  restore: (saved: Pick<BoardState, "pages" | "currentPageId" | "past" | "future">) => void;
  resetSession: () => void;

  undo: () => void;
  redo: () => void;
}

const snap = (s: Snapshot): Snapshot => ({ pages: s.pages, currentPageId: s.currentPageId });
const pushPast = (s: BoardState) => [...s.past.slice(-(MAX_HISTORY - 1)), snap(s)];
const mapCurrent = (s: BoardState, fn: (p: Page) => Page) =>
  s.pages.map((p) => (p.id === s.currentPageId ? fn(p) : p));

export const selectCurrentPage = (s: BoardState): Page =>
  s.pages.find((p) => p.id === s.currentPageId) ?? s.pages[0];

/** Zone de texte en cours d'édition, sinon zone sélectionnée : c'est elle que visent couleur et taille. */
export const selectActiveText = (s: BoardState): TextObject | undefined => {
  const id = s.editingId ?? s.selectedId;
  const o = id ? selectCurrentPage(s).objects.find((x) => x.id === id) : undefined;
  return o?.kind === "text" && !o.locked ? o : undefined;
};

/** Objet dont la palette modifie la couleur : texte actif ou forme sélectionnée. */
export const selectColorTarget = (s: BoardState): TextObject | ShapeObject | undefined => {
  const o = s.selectedId ? selectCurrentPage(s).objects.find((x) => x.id === s.selectedId) : undefined;
  return selectActiveText(s) ?? (o?.kind === "shape" && !o.locked ? o : undefined);
};

/** Style appliqué aux caractères sélectionnés de la zone en cours d'édition ; false s'il n'y a pas de sélection. */
function applyToSelection(s: BoardState, o: TextObject, patch: RunStyle): boolean {
  const sel = s.editingId === o.id ? s.textSel : null;
  if (!sel || sel.end <= sel.start) return false;
  s.patchEditedText(cleanRuns(o, styleRange(runsOf(o), sel.start, sel.end, patch)));
  return true;
}

/** Style de toute la zone (les passages perdent leur propre valeur) : pendant l'édition, ou zone sélectionnée. */
function styleZone<K extends StyleKey>(s: BoardState, o: TextObject, key: K, value: TextObject[K]) {
  const patch = setZoneStyle(o, key, value);
  if (s.editingId === o.id) s.patchEditedText(patch);
  else s.updateObject(o.id, patch);
}

/** Décalage d'une copie, en pixels de page. */
export const COPY_OFFSET = 30;

/** Copie d'un objet décalée de `n` fois le pas : nouvel identifiant, jamais verrouillée. */
function copyOf(o: BoardObject, n: number): BoardObject {
  const { locked: _, ...rest } = o;
  return { ...rest, id: nanoid(), x: o.x + n * COPY_OFFSET, y: o.y + n * COPY_OFFSET } as BoardObject;
}

// Presse-papiers interne : hors de l'état, il ne doit rien redessiner
let clipboard: { object: BoardObject; fromPage: string; pastes: Map<string, number> } | null = null;

const firstPage: Page = { id: nanoid(), objects: [], background: "blank" };

// Échelle de la page ajustée à l'écran entier : ni la taille de la fenêtre ni le zoom ne changent les épaisseurs
const defaultWidths = () =>
  baseWidths(useWidgetStore.getState().pxPerCm, fitView(window.screen.width, window.screen.height).s);

const initialBase = defaultWidths();

export const useBoardStore = create<BoardState>((set, get) => ({
  pages: [firstPage],
  currentPageId: firstPage.id,
  past: [],
  future: [],

  tool: "select",
  eraserMode: "object",
  highlighterMode: "free",
  color: "#111827",
  baseWidths: initialBase,
  widths: { ...initialBase },
  selectedId: null,
  textSize: DEFAULT_TEXT_SIZE,
  textFont: undefined,
  stamp: "star",
  stampSize: DEFAULT_STAMP_SIZE,
  editingId: null,
  editBase: null,
  textSel: null,
  interactingId: null,

  setInteracting: (interactingId) => set({ interactingId }),
  setTool: (tool) => set((s) => ({ tool, selectedId: tool === "select" ? s.selectedId : null, interactingId: null })),
  setEraserMode: (eraserMode) => set({ eraserMode }),
  setHighlighterMode: (highlighterMode) => set({ highlighterMode }),
  setColor: (color) => {
    const s = get();
    const target = selectColorTarget(s);
    if (target?.kind === "text" && applyToSelection(s, target, { color })) return;
    set({ color });
    if (target?.kind === "text") styleZone(s, target, "color", color);
    else if (target && s.editingId) s.patchEditedText({ color });
    else if (target) s.updateObject(target.id, { color });
  },
  setTextSize: (textSize) => {
    const s = get();
    const target = selectActiveText(s);
    if (target && applyToSelection(s, target, { fontSize: textSize })) return;
    set({ textSize });
    if (target) styleZone(s, target, "fontSize", textSize);
  },
  setTextFont: (textFont) => {
    const s = get();
    const target = selectActiveText(s);
    if (target && applyToSelection(s, target, { font: textFont ?? "" })) return;
    set({ textFont });
    if (target) styleZone(s, target, "font", textFont);
  },
  toggleTextStyle: (key) => {
    const s = get();
    const target = selectActiveText(s);
    if (!target) return;
    const sel = s.editingId === target.id ? s.textSel : null;
    if (sel && sel.end > sel.start) {
      applyToSelection(s, target, { [key]: !rangeStyle(target, sel.start, sel.end)[key] });
      return;
    }
    styleZone(s, target, key, target[key] ? undefined : true);
  },
  setTextSel: (textSel) => set({ textSel }),
  setStamp: (stamp) => set({ stamp }),
  setStampSize: (stampSize) => set({ stampSize }),
  setWidth: (key, w) => set((s) => ({ widths: { ...s.widths, [key]: w } })),
  applyDefaultWidths: () => {
    const b = defaultWidths();
    set({ baseWidths: b, widths: { ...b } });
  },
  select: (selectedId) => set((s) => ({ selectedId, interactingId: selectedId === s.interactingId ? s.interactingId : null })),

  // --- Édition de texte
  startNewText: (o) =>
    set((s) => ({
      editBase: snap(s),
      editingId: o.id,
      textSel: null,
      pages: mapCurrent(s, (p) => ({ ...p, objects: [...p.objects, o] })),
    })),

  startEditText: (id) =>
    set((s) => {
      const o = selectCurrentPage(s).objects.find((x) => x.id === id);
      if (o?.kind !== "text") return s;
      return { editBase: snap(s), editingId: id, textSel: null, color: o.color, textSize: o.fontSize, textFont: o.font };
    }),

  patchEditedText: (patch) =>
    set((s) => ({
      pages: mapCurrent(s, (p) => ({
        ...p,
        objects: p.objects.map((o) => (o.id === s.editingId ? ({ ...o, ...patch } as BoardObject) : o)),
      })),
    })),

  endTextEdit: () =>
    set((s) => {
      const { editingId: id, editBase: base } = s;
      if (!id || !base) return s;
      const closed = { editingId: null, editBase: null, textSel: null };
      const o = selectCurrentPage(s).objects.find((x) => x.id === id);
      const empty = o?.kind === "text" && !o.text.trim();
      const existed = base.pages.some((p) => p.objects.some((x) => x.id === id));

      // Zone neuve restée vide : comme si rien ne s'était passé
      if (empty && !existed) return { ...closed, pages: base.pages, selectedId: null };
      if (s.pages === base.pages) return closed; // rien de modifié
      const past = [...s.past.slice(-(MAX_HISTORY - 1)), base];
      if (empty) {
        return {
          ...closed,
          past,
          future: [],
          pages: mapCurrent(s, (p) => ({ ...p, objects: p.objects.filter((x) => x.id !== id) })),
          selectedId: null,
        };
      }
      return { ...closed, past, future: [] };
    }),

  checkpoint: () => set((s) => ({ past: pushPast(s), future: [] })),

  addObject: (o) =>
    set((s) => ({
      past: pushPast(s),
      future: [],
      pages: mapCurrent(s, (p) => ({ ...p, objects: [...p.objects, o] })),
    })),

  insertObject: (o, index, replaceId) =>
    set((s) => ({
      past: pushPast(s),
      future: [],
      pages: mapCurrent(s, (p) => {
        const objects = p.objects.slice();
        objects.splice(Math.max(0, Math.min(index, objects.length)), 0, o);
        return { ...p, objects: replaceId ? objects.filter((x) => x.id !== replaceId) : objects };
      }),
    })),

  removeObject: (id, record = true) =>
    set((s) => ({
      past: record ? pushPast(s) : s.past,
      future: record ? [] : s.future,
      pages: mapCurrent(s, (p) => ({ ...p, objects: p.objects.filter((o) => o.id !== id) })),
      selectedId: s.selectedId === id ? null : s.selectedId,
    })),

  updateObject: (id, patch) =>
    set((s) => ({
      past: pushPast(s),
      future: [],
      pages: mapCurrent(s, (p) => ({
        ...p,
        objects: p.objects.map((o) => (o.id === id ? ({ ...o, ...patch } as BoardObject) : o)),
      })),
    })),

  duplicateObject: (id) =>
    set((s) => {
      const objects = selectCurrentPage(s).objects;
      const o = objects.find((x) => x.id === id);
      if (!o) return s;
      // Dupliquer plusieurs fois : chaque copie se pose un cran plus loin que la précédente
      const taken = (n: number) =>
        objects.some((x) => x.kind === o.kind && x.x === o.x + n * COPY_OFFSET && x.y === o.y + n * COPY_OFFSET);
      let n = 1;
      while (taken(n)) n++;
      const copy = copyOf(o, n);
      return {
        past: pushPast(s),
        future: [],
        pages: mapCurrent(s, (p) => ({ ...p, objects: [...p.objects, copy] })),
      };
    }),

  toggleLock: (id) =>
    set((s) => {
      if (!selectCurrentPage(s).objects.some((x) => x.id === id)) return s;
      return {
        past: pushPast(s),
        future: [],
        interactingId: null,
        pages: mapCurrent(s, (p) => ({
          ...p,
          objects: p.objects.map((o) => {
            if (o.id !== id) return o;
            const { locked, ...rest } = o;
            return (locked ? rest : { ...o, locked: true }) as BoardObject;
          }),
        })),
      };
    }),

  copyObject: (id) => {
    const s = get();
    const o = selectCurrentPage(s).objects.find((x) => x.id === id);
    if (!o) return false;
    clipboard = { object: o, fromPage: s.currentPageId, pastes: new Map() };
    return true;
  },

  pasteObject: () => {
    if (!clipboard) return false;
    const s = get();
    const page = s.currentPageId;
    // Sur la page d'origine, chaque collage se décale un peu plus ; sur une autre page, le premier reste en place
    const count = (clipboard.pastes.get(page) ?? 0) + 1;
    clipboard.pastes.set(page, count);
    const copy = copyOf(clipboard.object, page === clipboard.fromPage ? count : count - 1);
    s.addObject(copy);
    set({ selectedId: copy.id, interactingId: null });
    return true;
  },

  clear: () =>
    set((s) => {
      const objects = selectCurrentPage(s).objects;
      const kept = objects.filter((o) => o.locked);
      if (kept.length === objects.length) return s;
      return {
        past: pushPast(s),
        future: [],
        pages: mapCurrent(s, (p) => ({ ...p, objects: kept })),
        selectedId: kept.some((o) => o.id === s.selectedId) ? s.selectedId : null,
      };
    }),

  // --- Pages
  addPage: () =>
    set((s) => {
      const page: Page = { id: nanoid(), objects: [], background: selectCurrentPage(s).background };
      const idx = s.pages.findIndex((p) => p.id === s.currentPageId);
      return {
        past: pushPast(s),
        future: [],
        pages: [...s.pages.slice(0, idx + 1), page, ...s.pages.slice(idx + 1)],
        currentPageId: page.id,
        selectedId: null,
      };
    }),

  duplicatePage: (id) =>
    set((s) => {
      const idx = s.pages.findIndex((p) => p.id === id);
      if (idx < 0) return s;
      const src = s.pages[idx];
      const copy: Page = { ...src, id: nanoid(), objects: src.objects.map((o) => ({ ...o, id: nanoid() })) };
      return {
        past: pushPast(s),
        future: [],
        pages: [...s.pages.slice(0, idx + 1), copy, ...s.pages.slice(idx + 1)],
        currentPageId: copy.id,
        selectedId: null,
      };
    }),

  selectPage: (id) => set({ currentPageId: id, selectedId: null, interactingId: null }),

  removePage: (id) =>
    set((s) => {
      if (s.pages.length <= 1) return s;
      const idx = s.pages.findIndex((p) => p.id === id);
      const pages = s.pages.filter((p) => p.id !== id);
      const currentPageId =
        s.currentPageId === id ? pages[Math.max(0, idx - 1)].id : s.currentPageId;
      return { past: pushPast(s), future: [], pages, currentPageId, selectedId: null };
    }),

  reorderPages: (from, to) =>
    set((s) => {
      if (from === to || from < 0 || to < 0) return s;
      const pages = [...s.pages];
      const [moved] = pages.splice(from, 1);
      pages.splice(to, 0, moved);
      return { past: pushPast(s), future: [], pages };
    }),

  setBackground: (background) =>
    set((s) => {
      // Évite le "stylo noir sur tableau noir"
      let color = s.color;
      if (background === "black" && color === "#111827") color = "#ffffff";
      if (background !== "black" && color === "#ffffff") color = "#111827";
      return {
        past: pushPast(s),
        future: [],
        pages: mapCurrent(s, (p) => ({ ...p, background })),
        color,
      };
    }),

  setPageTall: (id, tall) =>
    set((s) => {
      const page = s.pages.find((p) => p.id === id);
      if (!page || !!page.tall === tall) return s;
      const { tall: _, ...rest } = page;
      const next: Page = tall ? { ...rest, tall: true } : rest;
      return { past: pushPast(s), future: [], pages: s.pages.map((p) => (p.id === id ? next : p)) };
    }),

  // --- Session
  loadSession: (pages, currentPageId) =>
    set({ pages, currentPageId, past: [], future: [], selectedId: null, editingId: null, editBase: null }),

  restore: ({ pages, currentPageId, past, future }) =>
    set({ pages, currentPageId, past, future, selectedId: null, editingId: null, editBase: null, interactingId: null }),

  resetSession: () => {
    const page: Page = { id: nanoid(), objects: [], background: "blank" };
    set({ pages: [page], currentPageId: page.id, past: [], future: [], selectedId: null, editingId: null, editBase: null });
  },

  // --- Historique
  undo: () => {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    set({
      pages: prev.pages,
      currentPageId: prev.currentPageId,
      past: s.past.slice(0, -1),
      future: [snap(s), ...s.future],
      selectedId: null,
    });
  },

  redo: () => {
    const s = get();
    const next = s.future[0];
    if (!next) return;
    set({
      pages: next.pages,
      currentPageId: next.currentPageId,
      past: [...s.past, snap(s)],
      future: s.future.slice(1),
      selectedId: null,
    });
  },
}));
