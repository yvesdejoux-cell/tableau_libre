import { useEffect, useRef, useState } from "react";
import { Crop, EyeOff, Maximize, Minimize, Minus, Presentation, X } from "lucide-react";
import { useDraggable } from "../../hooks/useDraggable";
import { DESKTOP_UI, IS_TAURI } from "../../lib/files";
import { toggleFullscreen } from "../../lib/windowing";
import { cancelCapture, closeApp, enterHidden, exitHidden, finishCapture, minimizeApp, startCapture } from "../../lib/displayMode";
import { useModeStore } from "../../store/useModeStore";
import { DragGrip } from "../FloatingBox/BoxControls";

/** Mode tableau blanc, coin haut droit : Mode caché, − (réduire dans la barre des tâches) et × (fermer). */
export function WindowButtons() {
  if (!DESKTOP_UI) return <FullscreenButton />;
  return (
    <div data-ui className="fixed right-0 top-0 z-50 flex select-none items-center overflow-hidden rounded-bl-xl border-b border-l border-slate-200 bg-white/95 shadow-lg backdrop-blur">
      <button
        type="button"
        title="Mode caché : voir et utiliser le bureau, écrire par-dessus"
        aria-label="Mode caché"
        onClick={() => void enterHidden()}
        className="flex h-12 w-14 items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200"
      >
        <EyeOff size={22} />
      </button>
      <button
        type="button"
        title="Réduire dans la barre des tâches"
        aria-label="Réduire"
        onClick={() => void minimizeApp()}
        className="flex h-12 w-14 items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200"
      >
        <Minus size={24} />
      </button>
      <button
        type="button"
        title="Fermer Tableau Libre"
        aria-label="Fermer"
        onClick={() => void closeApp()}
        className="flex h-12 w-14 items-center justify-center text-slate-700 hover:bg-red-600 hover:text-white active:bg-red-700"
      >
        <X size={24} />
      </button>
    </div>
  );
}

/** Version web, même coin : un seul bouton, plein écran (le tableau prend tout l'écran du TBI). */
function FullscreenButton() {
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  if (!document.fullscreenEnabled) return null;
  const label = full ? "Quitter le plein écran" : "Plein écran";
  return (
    <div data-ui className="fixed right-0 top-0 z-50 flex select-none items-center overflow-hidden rounded-bl-xl border-b border-l border-slate-200 bg-white/95 shadow-lg backdrop-blur">
      <button
        type="button"
        title={`${label} (F11)`}
        aria-label={label}
        onClick={() => void toggleFullscreen().catch(() => {})}
        className="flex h-12 w-14 items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200"
      >
        {full ? <Minimize size={22} /> : <Maximize size={22} />}
      </button>
    </div>
  );
}

/** Mode caché : petite barre flottante, retour au tableau et capture. */
export function HiddenBar() {
  const drag = useDraggable("barre-mode-cache", (w) => ({ x: window.innerWidth - w - 16, y: 16 }));
  const pending = useModeStore((s) => !!s.capture);

  return (
    <div
      {...drag.boxProps}
      data-ui
      className="fixed z-50 flex select-none items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-lg backdrop-blur"
    >
      <DragGrip handlers={drag.handlers} vertical className="h-10 w-7" />
      <button
        type="button"
        onClick={() => void startCapture()}
        disabled={!IS_TAURI}
        title={IS_TAURI ? "Capturer une zone de l'écran" : "Capture disponible dans la version bureau"}
        className="flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
      >
        <Crop size={18} /> Capture
        {pending && <span className="h-2.5 w-2.5 rounded-full bg-green-500" title="Capture prête" />}
      </button>
      <button
        type="button"
        onClick={() => void exitHidden()}
        title="Revenir au tableau (les annotations sur le bureau sont effacées)"
        className="flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700"
      >
        <Presentation size={18} /> Retour au tableau
      </button>
    </div>
  );
}

type Rect = { x: number; y: number; w: number; h: number };
const norm = (a: { x: number; y: number }, b: { x: number; y: number }): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(b.x - a.x),
  h: Math.abs(b.y - a.y),
});

/** Cadrage de la capture : l'écran figé, on trace le rectangle à garder. */
export function CaptureOverlay() {
  const shot = useModeStore((s) => s.shot);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);

  useEffect(() => {
    setRect(null);
    if (!shot) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cancelCapture();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shot]);

  if (!shot) return null;
  const r = rect;

  return (
    <div
      data-ui
      className="fixed inset-0 z-[70] cursor-crosshair select-none"
      style={{ touchAction: "none" }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, y: e.clientY };
        setRect({ x: e.clientX, y: e.clientY, w: 0, h: 0 });
      }}
      onPointerMove={(e) => start.current && setRect(norm(start.current, { x: e.clientX, y: e.clientY }))}
      onPointerUp={(e) => {
        if (!start.current) return;
        const done = norm(start.current, { x: e.clientX, y: e.clientY });
        start.current = null;
        if (done.w >= 8 && done.h >= 8) finishCapture(done);
        else setRect(null);
      }}
    >
      {/* L'écran tel qu'il était, puis un voile, percé à l'endroit du rectangle */}
      <img src={shot.url} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />
      <svg className="pointer-events-none absolute inset-0 h-full w-full">
        <path
          fillRule="evenodd"
          fill="rgba(15, 23, 42, 0.45)"
          d={`M0,0 H${window.innerWidth} V${window.innerHeight} H0 Z` + (r ? ` M${r.x},${r.y} h${r.w} v${r.h} h${-r.w} Z` : "")}
        />
        {r && <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke="#2563eb" strokeWidth={2} strokeDasharray="6 4" />}
      </svg>
      {!r && (
        <div className="pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 rounded-lg bg-slate-900/90 px-4 py-2 text-sm text-white shadow-lg">
          Tracez le rectangle à capturer (Échap pour annuler)
        </div>
      )}
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={cancelCapture}
        className="absolute right-4 top-4 flex h-10 items-center gap-2 rounded-lg bg-white px-3 text-sm font-medium text-slate-700 shadow-lg hover:bg-slate-100"
      >
        <X size={18} /> Annuler
      </button>
    </div>
  );
}

/** Message bref (capture prête…). */
export function ModeNotice() {
  const notice = useModeStore((s) => s.notice);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => useModeStore.setState({ notice: null }), 3500);
    return () => clearTimeout(t);
  }, [notice]);
  if (!notice) return null;
  return (
    <div className="pointer-events-none fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-slate-900/90 px-4 py-2 text-sm text-white shadow-lg">
      {notice}
    </div>
  );
}
