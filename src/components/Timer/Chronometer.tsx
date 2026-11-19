import { useEffect, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { AArrowDown, AArrowUp, Check, ChevronDown, ChevronUp, EllipsisVertical, Pause, Play, RotateCcw, X } from "lucide-react";
import { DragGrip } from "../FloatingBox/BoxControls";
import { useDraggable } from "../../hooks/useDraggable";

/** Ouverture de la fenêtre, depuis la barre d'outils. Le chronomètre n'est pas enregistré dans le document. */
export const useChronoStore = create<{ open: boolean; toggle: () => void; close: () => void }>((set) => ({
  open: false,
  toggle: () => set((s) => ({ open: !s.open })),
  close: () => set({ open: false }),
}));

type Mode = "chrono" | "minuteur";

const SIZES = [36, 56, 88, 132]; // taille des chiffres, en pixels
const PRESETS = [1, 5, 10]; // minutes
const SIZE_KEY = "tableau-libre:chrono-taille";
export const MAX_MS = 99 * 60_000 + 59_000;
const REPEAT_DELAY = 400; // doigt maintenu sur une flèche : défilement après ce délai…
const REPEAT_EVERY = 70; // …à ce rythme

const readSize = () => {
  try {
    const n = Number(localStorage.getItem(SIZE_KEY));
    return Number.isInteger(n) && n >= 0 && n < SIZES.length ? n : 1;
  } catch {
    return 1;
  }
};

const pad = (n: number) => String(n).padStart(2, "0");

/** mm:ss, ou h:mm:ss au-delà d'une heure ; un minuteur arrondit à la seconde supérieure (il affiche 0:01 jusqu'au bout). */
export function formatTime(ms: number, roundUp = false) {
  const total = roundUp ? Math.ceil(ms / 1000) : Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * Durée du minuteur après un cran de flèche. Les minutes vont de 0 à 99 ; les secondes tournent de 59 à 0
 * (sans toucher aux minutes), comme sur un minuteur de cuisine. Jamais moins d'une seconde.
 */
export function stepDuration(ms: number, unit: "min" | "s", step: 1 | -1) {
  let m = Math.floor(ms / 60_000);
  let s = Math.round((ms % 60_000) / 1000);
  if (unit === "min") m = Math.max(0, Math.min(99, m + step));
  else s = (s + step + 60) % 60;
  return Math.max(1000, (m * 60 + s) * 1000);
}

/** Couleur de la barre du minuteur : verte, orange sur le dernier quart, rouge les 10 dernières secondes. */
export function barColor(left: number, duration: number) {
  if (left <= 10_000) return "#dc2626";
  if (left <= duration / 4) return "#f59e0b";
  return "#16a34a";
}

/** Sonnerie de fin du minuteur : trois séries de trois bips, synthétisés (aucun fichier son). */
function ring() {
  try {
    const ctx = new AudioContext();
    for (let serie = 0; serie < 3; serie++) {
      for (let i = 0; i < 3; i++) {
        const t = ctx.currentTime + serie * 1.1 + i * 0.22;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.2);
      }
    }
    setTimeout(() => void ctx.close(), 4000);
  } catch {
    // pas de son disponible : le clignotement suffit
  }
}

/** Petit bouton carré à icône. */
function IconButton(props: { label: string; onClick: () => void; children: ReactNode; primary?: boolean; light?: boolean; disabled?: boolean }) {
  const look = props.primary
    ? "bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800"
    : props.light
      ? "text-white hover:bg-white/20 active:bg-white/30"
      : "text-slate-600 hover:bg-slate-100 active:bg-slate-200";
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl disabled:opacity-30 ${look}`}
    >
      {props.children}
    </button>
  );
}

/** Flèche de réglage : un toucher = un cran, doigt maintenu = défilement rapide. */
function StepArrow({ label, up, onStep }: { label: string; up: boolean; onStep: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const repeat = () => {
    onStep();
    timer.current = setTimeout(repeat, REPEAT_EVERY);
  };
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="flex h-9 w-full items-center justify-center rounded-lg text-blue-600 hover:bg-blue-50 active:bg-blue-100"
      style={{ touchAction: "none" }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onStep();
        timer.current = setTimeout(repeat, REPEAT_DELAY);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onStep())}
    >
      {up ? <ChevronUp size={24} /> : <ChevronDown size={24} />}
    </button>
  );
}

function Chrono() {
  const drag = useDraggable("chrono", (w) => ({ x: window.innerWidth - w - 24, y: 80 }));
  const close = useChronoStore((s) => s.close);
  const [mode, setMode] = useState<Mode>("chrono");
  const [size, setSize] = useState(readSize);
  const [duration, setDuration] = useState(5 * 60_000); // minuteur
  const [elapsed, setElapsed] = useState(0); // temps écoulé hors marche en cours
  const [startedAt, setStartedAt] = useState<number | null>(null); // marche en cours
  const [, tick] = useState(0);
  const [ringing, setRinging] = useState(false);
  const [editing, setEditing] = useState(false); // réglage du minuteur
  const [menu, setMenu] = useState(false);
  const rang = useRef(false);

  const running = startedAt !== null;
  const now = running ? elapsed + performance.now() - startedAt : elapsed;
  const left = Math.max(0, duration - now);
  const finished = mode === "minuteur" && left <= 0;
  const shown = mode === "chrono" ? Math.min(now, MAX_MS) : left;
  const fresh = !running && elapsed === 0; // rien de commencé
  const fontSize = SIZES[size];

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(id);
  }, [running]);

  // Fin du minuteur : arrêt, sonnerie, clignotement jusqu'au prochain toucher
  useEffect(() => {
    if (mode !== "minuteur" || !running || left > 0 || rang.current) return;
    rang.current = true;
    setElapsed(duration);
    setStartedAt(null);
    setRinging(true);
    ring();
  });

  const reset = () => {
    setStartedAt(null);
    setElapsed(0);
    setRinging(false);
    rang.current = false;
  };
  const startPause = () => {
    setEditing(false);
    if (running) {
      setElapsed(now);
      setStartedAt(null);
    } else if (!finished) {
      setStartedAt(performance.now());
    }
  };
  const changeMode = (m: Mode) => {
    reset();
    setEditing(false);
    setMode(m);
  };
  const resize = (step: 1 | -1) => {
    const n = Math.max(0, Math.min(SIZES.length - 1, size + step));
    setSize(n);
    try {
      localStorage.setItem(SIZE_KEY, String(n));
    } catch {
      // la taille reviendra par défaut au prochain démarrage
    }
  };
  const step = (unit: "min" | "s", dir: 1 | -1) => setDuration((d) => stepDuration(d, unit, dir));

  const digits = "font-semibold leading-none tabular-nums";
  const minutes = Math.floor(duration / 60_000);
  const seconds = Math.round((duration % 60_000) / 1000);
  const canEdit = mode === "minuteur" && fresh;

  return (
    <div
      {...drag.boxProps}
      data-ui
      className={`fixed z-50 select-none rounded-2xl border shadow-xl ${
        ringing ? "tl-chrono-ring border-red-700 text-white" : finished ? "border-red-700 bg-red-600 text-white" : "border-slate-200 bg-white/95 text-slate-900 backdrop-blur"
      }`}
      style={drag.boxProps.style}
      onPointerDownCapture={() => setRinging(false)}
    >
      <div className="relative flex items-center gap-1 overflow-hidden rounded-2xl p-1 pl-0">
        <DragGrip handlers={drag.handlers} vertical className={`h-10 w-6 ${finished ? "text-red-200" : ""}`} />

        {editing ? (
          <div className="flex items-center gap-1 px-1">
            {(["min", "s"] as const).map((unit, i) => (
              <div key={unit} className="flex items-center">
                {i === 1 && <span className={digits} style={{ fontSize, marginInline: 2 }}>:</span>}
                <div className="flex flex-col items-center" style={{ minWidth: fontSize * 1.2 }}>
                  <StepArrow label={unit === "min" ? "Une minute de plus" : "Une seconde de plus"} up onStep={() => step(unit, 1)} />
                  <span className={digits} style={{ fontSize }}>{pad(unit === "min" ? minutes : seconds)}</span>
                  <StepArrow label={unit === "min" ? "Une minute de moins" : "Une seconde de moins"} up={false} onStep={() => step(unit, -1)} />
                </div>
              </div>
            ))}
            <div className="ml-2 flex flex-col gap-1">
              {PRESETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDuration(m * 60_000)}
                  className={`h-8 rounded-lg px-2.5 text-xs font-medium ${duration === m * 60_000 ? "bg-blue-100 text-blue-700" : "border border-slate-200 text-slate-600 hover:bg-slate-100"}`}
                >
                  {m} min
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button
            type="button"
            role="timer"
            disabled={!canEdit}
            title={canEdit ? "Régler le minuteur" : undefined}
            aria-label={canEdit ? `Régler le minuteur, ${formatTime(shown, true)}` : undefined}
            onClick={() => canEdit && setEditing(true)}
            className={`rounded-xl px-1.5 ${digits} ${canEdit ? "hover:bg-slate-100" : "cursor-default"}`}
            style={{ fontSize, paddingBlock: fontSize * 0.12 }}
          >
            {formatTime(shown, mode === "minuteur")}
          </button>
        )}

        {!finished && (
          <IconButton label={running ? "Pause" : elapsed > 0 ? "Reprendre" : "Démarrer"} onClick={startPause} primary>
            {running ? <Pause size={20} /> : <Play size={20} />}
          </IconButton>
        )}
        {editing ? (
          <IconButton label="Valider le réglage" onClick={() => setEditing(false)}>
            <Check size={20} />
          </IconButton>
        ) : (
          <IconButton label="Remise à zéro" onClick={reset} light={finished} disabled={fresh && !finished}>
            <RotateCcw size={20} />
          </IconButton>
        )}
        {!finished && (
          <IconButton label="Réglages du chronomètre" onClick={() => setMenu((v) => !v)}>
            <EllipsisVertical size={20} />
          </IconButton>
        )}

        {/* Minuteur : barre du temps restant, le long du bas */}
        {mode === "minuteur" && !finished && (running || elapsed > 0) && (
          <span
            aria-hidden
            className="absolute bottom-0 left-0 h-1.5 transition-[width] duration-100 ease-linear"
            style={{ width: `${(left / duration) * 100}%`, backgroundColor: barColor(left, duration) }}
          />
        )}
      </div>

      {menu && !finished && (
        <div className="tl-pop absolute right-0 top-full mt-1.5 flex w-56 flex-col gap-1 rounded-xl border border-slate-200 bg-white p-1.5 text-slate-700 shadow-xl">
          <div className="flex gap-1">
            {(["chrono", "minuteur"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => {
                  changeMode(m);
                  setMenu(false);
                }}
                className={`h-9 flex-1 rounded-lg text-sm font-medium ${mode === m ? "bg-blue-100 text-blue-700" : "text-slate-500 hover:bg-slate-100"}`}
              >
                {m === "chrono" ? "Chronomètre" : "Minuteur"}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between rounded-lg px-2 text-sm">
            Taille
            <div className="flex">
              <IconButton label="Chiffres plus petits" onClick={() => resize(-1)} disabled={size === 0}>
                <AArrowDown size={20} />
              </IconButton>
              <IconButton label="Chiffres plus grands" onClick={() => resize(1)} disabled={size === SIZES.length - 1}>
                <AArrowUp size={20} />
              </IconButton>
            </div>
          </div>
          <button type="button" onClick={close} className="flex h-9 items-center gap-2 rounded-lg px-2 text-sm hover:bg-slate-100">
            <X size={18} />
            Fermer le chronomètre
          </button>
        </div>
      )}
    </div>
  );
}

export default function Chronometer() {
  const open = useChronoStore((s) => s.open);
  return open ? <Chrono /> : null;
}
