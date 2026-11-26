import { useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useViewStore } from "../../store/useViewStore";

/**
 * Ascenseur d'une page double, sur le bord droit : large, pour le doigt ou le stylet.
 * Le curseur montre la partie visible ; on le fait glisser, on touche le rail pour y aller,
 * ou on avance d'un demi-écran avec les flèches.
 */
export default function PageScrollbar() {
  const { s, y, vh, ph } = useViewStore();
  const rail = useRef<HTMLDivElement>(null);
  const grab = useRef<{ id: number; startY: number; viewY: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const total = ph * s; // hauteur de la page à l'écran
  if (total <= vh + 1) return null; // tout est visible : rien à faire défiler

  const railH = () => rail.current?.clientHeight ?? 1;
  const view = useViewStore.getState;
  const moveTo = (top: number) => view().setView({ s: view().s, x: view().x, y: top });

  const thumbPart = vh / total;
  const topPart = -y / total;

  const onRailDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const r = rail.current!.getBoundingClientRect();
    const at = (e.clientY - r.top) / r.height; // position touchée sur le rail, de 0 à 1
    const thumb = e.target instanceof Element && e.target.closest("[data-thumb]");
    // Toucher le rail : la partie visible se centre sur ce point, puis suit le doigt
    if (!thumb) moveTo(-(at - thumbPart / 2) * total);
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { id: e.pointerId, startY: e.clientY, viewY: view().y };
    setDragging(true);
  };
  const onRailMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    moveTo(g.viewY - ((e.clientY - g.startY) * total) / railH());
  };
  const onRailUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (grab.current?.id !== e.pointerId) return;
    grab.current = null;
    setDragging(false);
  };

  const step = (dir: 1 | -1) => view().scrollBy(dir * vh * 0.5);
  const arrow = "flex h-12 w-full shrink-0 items-center justify-center text-slate-600 hover:bg-slate-100 active:bg-slate-200";

  return (
    <div
      data-ui
      // sous les boutons de la fenêtre, au-dessus de la barre de zoom (à leur place par défaut)
      className="absolute bottom-[76px] right-1 top-14 z-30 flex w-12 select-none flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/90 shadow-lg backdrop-blur"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <button type="button" aria-label="Monter" title="Monter" className={arrow} onClick={() => step(-1)}>
        <ChevronUp size={26} />
      </button>
      <div
        ref={rail}
        role="scrollbar"
        aria-orientation="vertical"
        aria-label="Position dans la page"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round((topPart / Math.max(1e-6, 1 - thumbPart)) * 100)}
        className="relative mx-1.5 flex-1 rounded-xl bg-slate-100"
        style={{ touchAction: "none" }}
        onPointerDown={onRailDown}
        onPointerMove={onRailMove}
        onPointerUp={onRailUp}
        onPointerCancel={onRailUp}
      >
        <div
          data-thumb
          className={`absolute inset-x-0 rounded-xl ${dragging ? "bg-blue-700" : "bg-blue-600"}`}
          style={{ top: `${topPart * 100}%`, height: `${thumbPart * 100}%` }}
        />
      </div>
      <button type="button" aria-label="Descendre" title="Descendre" className={arrow} onClick={() => step(1)}>
        <ChevronDown size={26} />
      </button>
    </div>
  );
}
