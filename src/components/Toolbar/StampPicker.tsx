import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { STAMPS, STAMP_SIZES, stampUrl, type StampId } from "../../lib/stamps";

const SIZE_LABELS = ["Petit", "Moyen", "Grand"];

/** Choix du tampon et de sa taille, à côté de la barre d'outils. */
export default function StampPicker(props: {
  anchor: DOMRect;
  value: StampId;
  size: number;
  onPick: (id: StampId) => void;
  onSize: (n: number) => void;
  onClose: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const { onClose } = props;

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!boxRef.current?.contains(t) && !(t as Element).closest?.("[data-stamp-button]")) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const W = 296;
  const left = props.anchor.right + 8 + W < window.innerWidth ? props.anchor.right + 8 : props.anchor.left - W - 8;
  const top = Math.max(8, Math.min(props.anchor.top - 60, window.innerHeight - 420));

  // Rendu hors de la barre d'outils, dont le flou d'arrière-plan piégerait un élément « fixed »
  return createPortal(
    <div
      ref={boxRef}
      data-ui
      className="fixed z-[60] rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
      style={{ left: Math.max(8, left), top, width: W }}
    >
      <div className="grid grid-cols-5 gap-1">
        {STAMPS.map((st) => (
          <button
            key={st.id}
            type="button"
            title={st.label}
            aria-label={st.label}
            onClick={() => props.onPick(st.id)}
            className={`flex h-[52px] items-center justify-center rounded-xl ${
              props.value === st.id ? "bg-blue-100 ring-2 ring-blue-600" : "hover:bg-slate-100"
            }`}
          >
            <img src={stampUrl(st.id)} alt="" className="h-10 w-10" draggable={false} />
          </button>
        ))}
      </div>
      <hr className="my-2 border-slate-200" />
      <div className="flex gap-1">
        {STAMP_SIZES.map((n, i) => (
          <button
            key={n}
            type="button"
            onClick={() => props.onSize(n)}
            className={`h-10 flex-1 rounded-lg text-sm font-medium ${
              props.size === n ? "bg-blue-100 text-blue-800" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {SIZE_LABELS[i]}
          </button>
        ))}
      </div>
    </div>,
    document.body
  );
}
