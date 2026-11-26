import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Bold, Check, Italic, Keyboard, Type, Underline } from "lucide-react";
import { useDraggable } from "../../hooks/useDraggable";
import { TEXT_LINE_HEIGHT, TEXT_SIZES, textCss, textFont } from "../../lib/text";
import { cleanRuns, rangeStyle, replaceRange, resolve, runCss, runsOf, type Resolved, type RunStyle } from "../../lib/richText";
import { fontLabel } from "../../lib/fonts";
import FontPicker from "../Toolbar/FontPicker";
import { DragGrip, EdgeTab, RetractButton } from "../FloatingBox/BoxControls";
import { selectActiveText, useBoardStore } from "../../store/useBoardStore";
import { useViewStore } from "../../store/useViewStore";
import type { TextObject, TextRun } from "../../types";
import ScreenKeyboard from "./ScreenKeyboard";

type Sel = { start: number; end: number };

// --- Le champ de saisie et le texte à plusieurs styles

/** Nombre de caractères d'un nœud (les <br> de fin, ajoutés pour l'affichage, ne comptent pas). */
const textLength = (n: Node): number =>
  n.nodeType === Node.TEXT_NODE ? (n as Text).length : [...n.childNodes].reduce((a, c) => a + textLength(c), 0);

/** Sélection du champ, en positions de caractères ; null si elle est ailleurs. */
function readSel(el: HTMLElement): Sel | null {
  const sel = window.getSelection();
  if (!sel?.rangeCount) return null;
  const r = sel.getRangeAt(0);
  if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null;
  const at = (node: Node, offset: number) => {
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(node, offset);
    return textLength(pre.cloneContents());
  };
  return { start: at(r.startContainer, r.startOffset), end: at(r.endContainer, r.endOffset) };
}

/** Place la sélection du champ ; une position à la jonction de deux passages va dans le premier. */
function writeSel(el: HTMLElement, { start, end }: Sel) {
  const texts: Text[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  const point = (pos: number): [Node, number] => {
    let acc = 0;
    for (const t of texts) {
      if (pos <= acc + t.length) return [t, pos - acc];
      acc += t.length;
    }
    const last = texts[texts.length - 1];
    return last ? [last, last.length] : [el, 0];
  };
  const r = document.createRange();
  r.setStart(...point(start));
  r.setEnd(...point(end));
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(r);
}

/** Les passages tels qu'ils sont dans le champ : chaque morceau garde le style du passage qui le contient. */
function readRuns(el: HTMLElement): TextRun[] {
  const runs: TextRun[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const t = walker.currentNode as Text;
    const holder = t.parentElement?.closest<HTMLElement>("[data-run]");
    let style: RunStyle = {};
    if (holder && el.contains(holder)) {
      try {
        style = JSON.parse(holder.dataset.run ?? "{}");
      } catch {
        // passage illisible : style de la zone
      }
    }
    runs.push({ ...style, text: t.data });
  }
  return runs;
}

/** Affiche les passages dans le champ, aux tailles de l'écran. */
function renderRuns(el: HTMLElement, o: TextObject, scale: number) {
  const nodes: Node[] = [];
  for (const r of runsOf(o)) {
    if (!r.text) continue;
    const { text, ...style } = r;
    const span = document.createElement("span");
    span.dataset.run = JSON.stringify(style);
    const css = runCss(o, style, scale);
    Object.assign(span.style, { ...css, fontSize: `${css.fontSize}px`, fontWeight: String(css.fontWeight) });
    span.textContent = text;
    nodes.push(span);
  }
  // Sans lui, un retour à la ligne final ne s'affiche pas
  nodes.push(document.createElement("br"));
  el.replaceChildren(...nodes);
}

/** Ce qui, s'il change, oblige à réafficher le champ. */
const contentKey = (o: TextObject, scale: number) =>
  JSON.stringify([o.text, o.runs, o.color, o.fontSize, o.font, o.bold, o.italic, o.underline, scale]);

/**
 * Champ de saisie posé exactement sur la zone de texte en cours d'édition. On y sélectionne des lettres
 * pour leur donner une couleur, une taille, une police, du gras… (sans sélection : toute la zone).
 * L'édition se termine dès qu'on touche autre chose que le champ, le clavier, ou les réglages
 * de couleur et de taille (marqués `data-text-ui`). Le tableau (`data-board`) s'en charge lui-même,
 * pour que ce même geste ne crée pas aussitôt une nouvelle zone.
 */
export default function TextEditor() {
  const editing = useBoardStore((s) => (s.editingId ? selectActiveText(s) : undefined));
  const textSel = useBoardStore((s) => s.textSel);
  const patch = useBoardStore((s) => s.patchEditedText);
  const end = useBoardStore((s) => s.endTextEdit);
  const view = useViewStore();

  const ref = useRef<HTMLDivElement>(null);
  const rendered = useRef({ key: "", el: null as HTMLElement | null }); // contenu affiché, et dans quel champ
  const nextSel = useRef<Sel | null>(null); // curseur à placer au prochain affichage
  const lastPointer = useRef("mouse");
  const [kbChoice, setKbChoice] = useState<boolean | null>(null); // choix explicite de l'utilisateur
  const kbOpen = kbChoice ?? lastPointer.current !== "mouse"; // par défaut : ouvert au doigt ou au stylet

  const id = editing?.id;
  const current = () => {
    const s = useBoardStore.getState();
    return s.editingId ? selectActiveText(s) : undefined;
  };

  /** Remplace les caractères sélectionnés (ou `before` caractères avant le curseur) par `str`. */
  const edit = (str: string, before = 0) => {
    const o = current();
    const el = ref.current;
    if (!o || !el) return;
    const sel = readSel(el) ?? useBoardStore.getState().textSel ?? { start: o.text.length, end: o.text.length };
    const start = sel.start === sel.end ? Math.max(0, sel.start - before) : sel.start;
    nextSel.current = { start: start + str.length, end: start + str.length };
    patch(cleanRuns(o, replaceRange(runsOf(o), start, sel.end, str)));
  };

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      lastPointer.current = e.pointerType;
      const inside = (e.target as Element).closest?.("[data-text-ui],[data-board]");
      if (!inside) useBoardStore.getState().endTextEdit();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, []);

  // Début de l'édition : curseur à la fin ; la sélection du champ est suivie pour les réglages
  useEffect(() => {
    if (!id) return;
    const el = ref.current!;
    const o = current()!;
    // Le champ est déjà affiché (effet de mise en page) : curseur à la fin
    el.focus();
    writeSel(el, { start: o.text.length, end: o.text.length });

    // Le curseur reste dans le champ quand on touche un bouton (clavier écran, couleurs…)
    const keepFocus = (e: MouseEvent) => {
      // (sauf dans un autre champ : la recherche de police, par exemple)
      if (!el.contains(e.target as Node) && !(e.target instanceof HTMLInputElement)) e.preventDefault();
    };
    const onSelection = () => {
      const sel = readSel(el);
      if (sel) useBoardStore.getState().setTextSel(sel);
    };
    const onBeforeInput = (e: InputEvent) => {
      const t = e.inputType;
      if (t === "insertParagraph" || t === "insertLineBreak") {
        e.preventDefault();
        edit("\n");
      } else if (t === "insertFromPaste" || t === "insertFromDrop") {
        e.preventDefault();
        edit((e.dataTransfer?.getData("text/plain") ?? "").replace(/\r\n?/g, "\n"));
      } else if (t === "formatBold" || t === "formatItalic" || t === "formatUnderline") {
        e.preventDefault(); // Ctrl+B, Ctrl+I, Ctrl+U
        useBoardStore.getState().toggleTextStyle(t === "formatBold" ? "bold" : t === "formatItalic" ? "italic" : "underline");
      } else if (t.startsWith("format") || t.startsWith("history")) {
        e.preventDefault(); // ni mise en forme du navigateur, ni son annulation (l'historique est celui du tableau)
      }
    };
    const onInput = () => {
      const o = current();
      if (!o) return;
      const next = cleanRuns(o, readRuns(el));
      rendered.current = { key: contentKey({ ...o, ...next }, useViewStore.getState().s), el }; // le champ est déjà à jour
      patch(next);
    };
    window.addEventListener("mousedown", keepFocus, true);
    document.addEventListener("selectionchange", onSelection);
    el.addEventListener("beforeinput", onBeforeInput);
    el.addEventListener("input", onInput);
    return () => {
      window.removeEventListener("mousedown", keepFocus, true);
      document.removeEventListener("selectionchange", onSelection);
      el.removeEventListener("beforeinput", onBeforeInput);
      el.removeEventListener("input", onInput);
    };
  }, [id]);

  // Le champ se réaffiche quand le contenu change d'ailleurs (style appliqué, clavier écran, zoom)
  const key = editing ? contentKey(editing, view.s) : "";
  useLayoutEffect(() => {
    const el = ref.current;
    if (!editing || !el || (key === rendered.current.key && el === rendered.current.el)) return;
    const sel = nextSel.current ?? readSel(el) ?? useBoardStore.getState().textSel;
    nextSel.current = null;
    renderRuns(el, editing, view.s);
    rendered.current = { key, el };
    // La saisie reprend, sauf si on écrit ailleurs (la recherche de police, par exemple)
    if (!(document.activeElement instanceof HTMLInputElement)) {
      el.focus();
      if (sel) writeSel(el, sel);
    }
  }, [key]);

  if (!editing) return null;

  const shown: Partial<Resolved> = textSel && textSel.end > textSel.start ? rangeStyle(editing, textSel.start, textSel.end) : resolve(editing);

  return (
    <>
      <div
        ref={ref}
        data-text-ui
        role="textbox"
        aria-multiline
        aria-label="Texte"
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        inputMode={kbOpen ? "none" : undefined} // pas de clavier système par-dessus le nôtre
        onKeyDown={(e) => {
          if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
            e.preventDefault();
            end();
          }
        }}
        className="fixed z-40 m-0 block border-0 bg-transparent p-0"
        style={{
          left: view.x + editing.x * view.s,
          top: view.y + editing.y * view.s,
          width: editing.w * view.s,
          transform: `rotate(${editing.rotation}deg)`,
          transformOrigin: "0 0",
          color: editing.color,
          caretColor: editing.color,
          ...textCss(editing),
          fontSize: editing.fontSize * view.s,
          lineHeight: TEXT_LINE_HEIGHT,
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          outline: "2px dashed #2563eb",
          outlineOffset: 3,
          touchAction: "none",
        }}
      />

      <TextBar kbOpen={kbOpen} onToggleKeyboard={() => setKbChoice(!kbOpen)} onEnd={end} style={shown} />

      {kbOpen && <ScreenKeyboard edit={edit} />}
    </>
  );
}

function TextBar(props: { kbOpen: boolean; onToggleKeyboard: () => void; onEnd: () => void; style: Partial<Resolved> }) {
  const drag = useDraggable("texte", (w) => ({
    x: (window.innerWidth - w) / 2,
    y: 16,
  }));
  const [fontAnchor, setFontAnchor] = useState<DOMRect | null>(null);
  const setTextFont = useBoardStore((s) => s.setTextFont);
  const setTextSize = useBoardStore((s) => s.setTextSize);
  const toggleTextStyle = useBoardStore((s) => s.toggleTextStyle);
  const { style } = props;
  const mixedFont = !("font" in style); // sélection à plusieurs polices
  const fontName = mixedFont ? "Plusieurs polices" : fontLabel(style.font);

  const toggle = (key: "bold" | "italic" | "underline", label: string, icon: ReactNode) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={!!style[key]}
      onClick={() => toggleTextStyle(key)}
      className={`flex h-10 w-9 items-center justify-center rounded-lg text-slate-800 ${style[key] ? "bg-blue-100" : "hover:bg-slate-100"}`}
    >
      {icon}
    </button>
  );

  return (
    <>
      <EdgeTab drag={drag} id="texte" name="les réglages du texte" icon={<Type size={20} />} textUi />
      <div
        {...drag.boxProps}
        data-text-ui
        className="fixed z-50 flex select-none gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-lg backdrop-blur"
      >
        <DragGrip handlers={drag.handlers} vertical className="h-10 w-8" />
        {/* Police */}
        <button
          type="button"
          data-font-button
          title={`Police : ${fontName}`}
          aria-label={`Police : ${fontName}`}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setFontAnchor((cur) => (cur ? null : r));
          }}
          className={`flex h-10 max-w-44 items-center gap-2 rounded-lg px-2 ${
            fontAnchor ? "bg-blue-100 text-blue-800" : "text-slate-800 hover:bg-slate-100"
          }`}
        >
          <span className="text-lg leading-none" style={{ fontFamily: textFont(mixedFont ? undefined : style.font) }}>
            Aa
          </span>
          <span className="truncate text-sm">{fontName}</span>
        </button>
        {fontAnchor && (
          <FontPicker
            value={style.font}
            anchor={fontAnchor}
            onPick={(f) => {
              setTextFont(f);
              setFontAnchor(null);
            }}
            onClose={() => setFontAnchor(null)}
          />
        )}
        {/* Tailles */}
        <div className="flex items-center border-x border-slate-200 px-1">
          {TEXT_SIZES.map((n, i) => (
            <button
              key={n}
              type="button"
              aria-label={`Taille de texte ${n}`}
              title={`Taille ${i + 1}`}
              onClick={() => setTextSize(n)}
              className={`flex h-10 w-9 items-center justify-center rounded-lg font-semibold text-slate-800 ${
                style.fontSize === n ? "bg-blue-100" : "hover:bg-slate-100"
              }`}
              style={{ fontSize: 12 + i * 4 }}
            >
              A
            </button>
          ))}
        </div>
        {/* Gras, italique, souligné */}
        <div className="flex items-center border-r border-slate-200 pr-1">
          {toggle("bold", "Gras (Ctrl+B)", <Bold size={18} />)}
          {toggle("italic", "Italique (Ctrl+I)", <Italic size={18} />)}
          {toggle("underline", "Souligné (Ctrl+U)", <Underline size={18} />)}
        </div>
        <button
          type="button"
          onClick={props.onToggleKeyboard}
          className={`flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium ${
            props.kbOpen ? "bg-blue-100 text-blue-700" : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          <Keyboard size={18} /> Clavier
        </button>
        <button
          type="button"
          onClick={props.onEnd}
          className="flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700"
        >
          <Check size={18} /> Terminer
        </button>
        <RetractButton drag={drag} name="les réglages du texte" className="h-10 w-8" />
      </div>
    </>
  );
}
