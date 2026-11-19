import type { ReactNode } from "react";
import { Copy, Lock, LockOpen, Trash2 } from "lucide-react";
import { useBoardStore } from "../../store/useBoardStore";
import type { BoardObject } from "../../types";

/** Cadre de l'objet à l'écran, en pixels du tableau. */
export type ScreenBox = { x: number; y: number; width: number; height: number };

const BAR_H = 52; // hauteur de la barre : bouton de 44 px, marges et bordure
const GAP = 12;
const MARGIN = 8;

function BarButton(props: { label: string; icon: ReactNode; onClick: () => void; danger?: boolean; iconOnly?: boolean }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      title={props.iconOnly ? props.label : undefined}
      aria-label={props.iconOnly ? props.label : undefined}
      className={`flex h-11 items-center gap-2 whitespace-nowrap rounded-xl ${props.iconOnly ? "w-11 justify-center" : "px-3"} text-sm font-medium ${
        props.danger ? "text-red-600 hover:bg-red-50 active:bg-red-100" : "text-slate-700 hover:bg-slate-100 active:bg-slate-200"
      }`}
    >
      {props.icon}
      {!props.iconOnly && props.label}
    </button>
  );
}

/**
 * Boutons posés au-dessus de l'objet sélectionné (en dessous s'il n'y a pas la place) : sur un TBI, sans
 * clavier, c'est le seul moyen de dupliquer, verrouiller ou supprimer. Un objet verrouillé n'offre que son cadenas.
 */
export default function ObjectBar({ o, box }: { o: BoardObject; box: ScreenBox }) {
  const { duplicateObject, toggleLock, removeObject } = useBoardStore.getState();
  const above = box.y - GAP - BAR_H;
  const top = above >= MARGIN ? above : Math.min(box.y + box.height + GAP, window.innerHeight - BAR_H - MARGIN);
  const cx = box.x + box.width / 2;

  return (
    <div
      data-ui
      data-object-bar
      className="absolute z-20 flex gap-1 rounded-2xl border border-slate-200 bg-white/95 p-1 shadow-xl"
      style={{ top, left: cx }}
      // La largeur de la barre n'est connue qu'au rendu : centrée sur l'objet, mais gardée dans l'écran
      ref={(el) => {
        if (!el) return;
        const w = el.offsetWidth;
        const parent = el.parentElement?.clientWidth ?? window.innerWidth;
        el.style.left = `${Math.max(MARGIN, Math.min(cx - w / 2, parent - w - MARGIN))}px`;
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {o.locked ? (
        <BarButton label="Déverrouiller" icon={<LockOpen size={22} />} onClick={() => toggleLock(o.id)} iconOnly />
      ) : (
        <>
          <BarButton label="Dupliquer" icon={<Copy size={20} />} onClick={() => duplicateObject(o.id)} />
          <BarButton label="Verrouiller" icon={<Lock size={20} />} onClick={() => toggleLock(o.id)} />
          <BarButton label="Supprimer" icon={<Trash2 size={20} />} onClick={() => removeObject(o.id)} danger />
        </>
      )}
    </div>
  );
}
