import { useRef } from "react";
import { X } from "lucide-react";
import { clamp } from "../../lib/rulerGeometry";
import { useWidgetStore, type SpotlightWidget } from "../../store/useWidgetStore";

const MIN_R = 40;
const HANDLE = 22; // rayon de la poignée de taille, assez grand pour le doigt

/**
 * Projecteur : l'écran est assombri sauf dans un cercle.
 * - dans le cercle : le tableau reste utilisable (dessin, sélection…) ;
 * - glisser dans la zone sombre : déplace le cercle ;
 * - poignée sur le bord : change sa taille.
 */
export default function SpotlightView({ w }: { w: SpotlightWidget }) {
  const { updateSpotlight, toggleSpotlight, bringToFront } = useWidgetStore.getState();
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  // Contour de l'écran, puis le cercle : « evenodd » perce le trou, qui laisse passer les pointeurs
  const hole = `M${w.cx - w.r},${w.cy} a${w.r},${w.r} 0 1,0 ${2 * w.r},0 a${w.r},${w.r} 0 1,0 ${-2 * w.r},0 Z`;
  const d = `M0,0 H${vw} V${vh} H0 Z ${hole}`;

  const diag = Math.SQRT1_2;
  const handle = { x: w.cx + w.r * diag, y: w.cy + w.r * diag };
  const close = {
    x: clamp(w.cx + (w.r + 34) * diag, 28, vw - 28),
    y: clamp(w.cy - (w.r + 34) * diag, 28, vh - 28),
  };

  return (
    <svg className="absolute inset-0 h-full w-full" style={{ zIndex: w.z, touchAction: "none" }}>
      <path
        d={d}
        fillRule="evenodd"
        fill="rgba(15, 23, 42, 0.72)"
        style={{ pointerEvents: "auto", cursor: "move" }}
        onPointerDown={(e) => {
          bringToFront(w.id);
          e.currentTarget.setPointerCapture(e.pointerId);
          grab.current = { dx: e.clientX - w.cx, dy: e.clientY - w.cy };
        }}
        onPointerMove={(e) => {
          const g = grab.current;
          if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          updateSpotlight(w.id, { cx: clamp(e.clientX - g.dx, 0, vw), cy: clamp(e.clientY - g.dy, 0, vh) });
        }}
        onPointerUp={() => (grab.current = null)}
        onPointerCancel={() => (grab.current = null)}
      />
      <circle cx={w.cx} cy={w.cy} r={w.r} fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth={2} pointerEvents="none" />

      {/* Poignée de taille */}
      <g
        style={{ pointerEvents: "auto", cursor: "nwse-resize" }}
        onPointerDown={(e) => {
          e.stopPropagation();
          bringToFront(w.id);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const r = Math.hypot(e.clientX - w.cx, e.clientY - w.cy);
          updateSpotlight(w.id, { r: clamp(r, MIN_R, Math.max(vw, vh)) });
        }}
      >
        <circle cx={handle.x} cy={handle.y} r={HANDLE} fill="#ffffff" stroke="#2563eb" strokeWidth={3} />
        <path
          d={`M${handle.x - 7},${handle.y - 7} L${handle.x + 7},${handle.y + 7} M${handle.x + 7},${handle.y + 1} V${handle.y + 7} H${handle.x + 1} M${handle.x - 7},${handle.y - 1} V${handle.y - 7} H${handle.x - 1}`}
          stroke="#2563eb"
          strokeWidth={2.5}
          strokeLinecap="round"
          fill="none"
        />
      </g>

      {/* Fermer */}
      <foreignObject x={close.x - 20} y={close.y - 20} width={40} height={40} style={{ pointerEvents: "auto" }}>
        <button
          type="button"
          aria-label="Retirer le projecteur"
          title="Retirer le projecteur"
          onClick={toggleSpotlight}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-700 text-slate-200 hover:bg-slate-600"
        >
          <X size={18} />
        </button>
      </foreignObject>
    </svg>
  );
}
