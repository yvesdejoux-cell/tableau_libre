import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Search } from "lucide-react";
import { SCHOOL_FONTS, systemFonts } from "../../lib/fonts";
import { TEXT_FONT } from "../../lib/text";

const css = (font?: string) => (font ? `"${font}", ${TEXT_FONT}` : TEXT_FONT);
const same = (a?: string, b?: string) => (a ?? "Arial") === (b ?? "Arial");

/**
 * Choix de la police : la sélection scolaire d'abord, puis toutes les polices de l'ordinateur.
 * Marqué `data-text-ui` : l'utiliser ne termine pas la saisie en cours.
 */
export default function FontPicker(props: {
  value?: string;
  anchor: DOMRect;
  onPick: (font: string | undefined) => void;
  onClose: () => void;
}) {
  const [all, setAll] = useState<string[] | null>(null);
  const [query, setQuery] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    void systemFonts().then((list) => alive && setAll(list));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!boxRef.current?.contains(t) && !(t as Element).closest?.("[data-font-button]")) props.onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [props]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (all ?? []).filter((f) => !q || f.toLowerCase().includes(q));
  }, [all, query]);

  // À droite de la barre d'outils, ou à gauche si elle est contre le bord droit
  const W = 280;
  const left = props.anchor.right + 8 + W < window.innerWidth ? props.anchor.right + 8 : props.anchor.left - W - 8;
  const top = Math.max(8, Math.min(props.anchor.top - 40, window.innerHeight - 520));

  const item = (font: string | undefined, label: string, key: string) => (
    <button
      key={key}
      type="button"
      onClick={() => props.onPick(font)}
      className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left ${
        same(props.value, font) ? "bg-blue-100 text-blue-800" : "text-slate-800 hover:bg-slate-100"
      }`}
    >
      <span className="w-4 shrink-0">{same(props.value, font) && <Check size={16} />}</span>
      <span className="truncate text-lg" style={{ fontFamily: css(font) }}>
        {label}
      </span>
    </button>
  );

  // Rendu hors de la barre d'outils, dont le flou d'arrière-plan piégerait un élément « fixed »
  return createPortal(
    <div
      ref={boxRef}
      data-text-ui
      className="fixed z-[60] flex max-h-[min(512px,calc(100vh-16px))] flex-col rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
      style={{ left: Math.max(8, left), top, width: W }}
    >
      <div className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Pour l'école</div>
      {SCHOOL_FONTS.map((f) => item(f.font, f.label, `s-${f.label}`))}

      <hr className="my-2 border-slate-200" />
      <div className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Toutes les polices</div>
      <label className="mx-1 mb-1 flex items-center gap-2 rounded-lg border border-slate-200 px-2">
        <Search size={16} className="text-slate-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher"
          className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
      </label>
      <div className="min-h-24 flex-1 overflow-y-auto">
        {all === null ? (
          <div className="px-2 py-2 text-sm text-slate-400">Chargement…</div>
        ) : filtered.length ? (
          filtered.map((f) => item(f, f, `a-${f}`))
        ) : (
          <div className="px-2 py-2 text-sm text-slate-400">Aucune police trouvée</div>
        )}
      </div>
    </div>,
    document.body
  );
}
