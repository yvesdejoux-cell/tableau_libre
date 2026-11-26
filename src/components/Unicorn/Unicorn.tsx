import { useEffect, useRef, useState } from "react";
import { useBoardStore } from "../../store/useBoardStore";
import { useWidgetStore } from "../../store/useWidgetStore";
import { isUnicornCode, nextTaps, type Tap } from "./unicornCode";

/**
 * Surprise cachée : 3 touchers rapides, une pause, 3 touchers rapides, au même endroit du tableau, avec
 * n'importe quel outil. Une licorne traverse alors l'écran au galop en hennissant, suivie d'une pluie
 * d'étoiles. Ce que les 6 touchers ont fait (points de stylo, sélection…) est annulé, hors historique.
 */

const CROSS_MS = 4500; // traversée de l'écran
const STEP_MS = 400; // une foulée de galop (pattes et sabots)

type Saved = Parameters<ReturnType<typeof useBoardStore.getState>["restore"]>[0];

/** Écoute les touchers sur le tableau ; appelle `onCode` avec la position quand le motif est complet. */
function useUnicornCode(onCode: (x: number, y: number) => void) {
  const latest = useRef(onCode);
  latest.current = onCode;
  useEffect(() => {
    let taps: Tap[] = [];
    const before = new Map<Tap, Saved>(); // état du tableau juste avant chaque toucher de la série
    // Phase de capture : on passe avant le tableau, donc avant l'effet du toucher
    const onDown = (e: PointerEvent) => {
      if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
      const target = e.target instanceof Element ? e.target : null;
      if (!target?.closest("[data-board]") || target.closest("[data-ui]")) return;
      const tolerance = Math.max(24, useWidgetStore.getState().pxPerCm);
      const tap: Tap = { x: e.clientX, y: e.clientY, t: performance.now() };
      const { pages, currentPageId, past, future } = useBoardStore.getState();
      before.set(tap, { pages, currentPageId, past, future });
      taps = nextTaps(taps, tap, tolerance);
      for (const old of before.keys()) if (!taps.includes(old)) before.delete(old);
      if (!isUnicornCode(taps)) return;
      const back = before.get(taps[0]);
      taps = [];
      before.clear();
      // Après l'effet du dernier toucher (fin du geste) : on efface tout ce que la série a fait
      const undo = () => {
        window.removeEventListener("pointerup", undo, true);
        window.removeEventListener("pointercancel", undo, true);
        requestAnimationFrame(() => back && useBoardStore.getState().restore(back));
      };
      window.addEventListener("pointerup", undo, true);
      window.addEventListener("pointercancel", undo, true);
      latest.current(e.clientX, e.clientY);
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, []);
}

// --- Sons, synthétisés (aucun fichier)

function noiseBuffer(ctx: AudioContext, seconds: number) {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** Hennissement : un cri qui monte puis redescend en tremblant, et un souffle pour finir. */
function neigh(ctx: AudioContext, t0: number) {
  const dur = 1.5;
  const osc = ctx.createOscillator();
  osc.type = "sawtooth";
  const curve = new Float32Array(200);
  for (let i = 0; i < curve.length; i++) {
    const u = i / (curve.length - 1);
    const base = u < 0.12 ? 520 + (u / 0.12) * 680 : 1200 * Math.pow(420 / 1200, (u - 0.12) / 0.88);
    curve[i] = base * (1 + 0.13 * Math.sin(2 * Math.PI * 15 * u * dur));
  }
  osc.frequency.setValueCurveAtTime(curve, t0, dur);
  const formant = ctx.createBiquadFilter();
  formant.type = "bandpass";
  formant.frequency.value = 1400;
  formant.Q.value = 1.1;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(0.5, t0 + 0.06);
  gain.gain.setValueAtTime(0.5, t0 + dur * 0.6);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(formant).connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur);

  const snort = ctx.createBufferSource();
  snort.buffer = noiseBuffer(ctx, 0.35);
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 700;
  const g2 = ctx.createGain();
  const t1 = t0 + dur + 0.1;
  g2.gain.setValueAtTime(0.0001, t1);
  g2.gain.exponentialRampToValueAtTime(0.6, t1 + 0.04);
  g2.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.35);
  snort.connect(low).connect(g2).connect(ctx.destination);
  snort.start(t1);
}

/** Galop : trois coups de sabot par foulée, pendant toute la traversée. */
function gallop(ctx: AudioContext, t0: number) {
  const buf = noiseBuffer(ctx, 0.05);
  for (let step = 0; step * STEP_MS < CROSS_MS; step++) {
    [0, 0.09, 0.17].forEach((offset, k) => {
      const t = t0 + (step * STEP_MS) / 1000 + offset;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 380 + k * 90;
      band.Q.value = 2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.7, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      src.connect(band).connect(g).connect(ctx.destination);
      src.start(t);
    });
  }
}

function playSounds() {
  try {
    const ctx = new AudioContext();
    const t0 = ctx.currentTime + 0.05;
    gallop(ctx, t0);
    neigh(ctx, t0 + 0.4);
    setTimeout(() => void ctx.close(), CROSS_MS + 1500);
  } catch {
    // pas de son : la licorne passe quand même
  }
}

// --- Dessin

const RAINBOW = ["#f472b6", "#fb923c", "#facc15", "#4ade80", "#60a5fa", "#a78bfa"];
const LINE = "#7c3aed";

function Leg({ x, delay, far }: { x: number; delay: number; far?: boolean }) {
  return (
    <g className="tl-uni-leg" style={{ transformOrigin: `${x}px 82px`, animationDelay: `${-delay}s` }}>
      <rect x={x - 4.5} y={78} width={9} height={40} rx={4.5} fill={far ? "#ede9fe" : "#ffffff"} stroke={LINE} strokeWidth={2} />
      <rect x={x - 5} y={113} width={10} height={8} rx={2.5} fill="#a78bfa" stroke={LINE} strokeWidth={1.5} />
    </g>
  );
}

/** La licorne, de profil, tournée vers la droite (sens de la course). */
function UnicornSvg() {
  const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
  return (
    <svg viewBox="0 -12 200 140" width="100%" height="100%" aria-hidden style={{ overflow: "visible" }}>
      {/* Pattes de l'autre côté, puis queue */}
      <Leg x={66} delay={0.3} far />
      <Leg x={128} delay={0.1} far />
      <g className="tl-uni-tail" style={{ transformOrigin: "52px 62px" }}>
        {RAINBOW.map((c, i) => (
          <path key={c} d={`M52 ${60 + i * 2} q -24 ${-10 + i * 3} -38 ${12 + i * 5}`} fill="none" stroke={c} strokeWidth={6} strokeLinecap="round" />
        ))}
      </g>
      {/* Corps, pattes de ce côté, encolure */}
      <Leg x={74} delay={0.2} />
      <Leg x={120} delay={0} />
      <ellipse cx={95} cy={70} rx={46} ry={24} fill="#ffffff" stroke={LINE} strokeWidth={2.5} />
      <path d="M114 58 C118 40 128 26 142 18 L160 30 C148 40 140 56 138 74 Z" fill="#ffffff" stroke={LINE} strokeWidth={2.5} strokeLinejoin="round" />
      {/* Crinière arc-en-ciel le long de l'encolure */}
      <g className="tl-uni-mane" style={{ transformOrigin: "140px 30px" }}>
        {RAINBOW.map((c, i) => {
          const u = i / (RAINBOW.length - 1);
          return (
            <path key={c} d={`M${lerp(146, 116, u)} ${lerp(14, 54, u)} q -16 3 -21 17`} fill="none" stroke={c} strokeWidth={6} strokeLinecap="round" />
          );
        })}
      </g>
      {/* Tête */}
      <path d="M146 18 L147 4 L155 15 Z" fill="#ffffff" stroke={LINE} strokeWidth={2} strokeLinejoin="round" />
      <ellipse cx={158} cy={30} rx={20} ry={12} transform="rotate(28 158 30)" fill="#ffffff" stroke={LINE} strokeWidth={2.5} />
      <ellipse cx={171} cy={40} rx={9} ry={7.5} fill="#fce7f3" stroke={LINE} strokeWidth={2} />
      <circle cx={174} cy={41} r={1.4} fill="#9d174d" />
      <circle cx={163} cy={33} r={3} fill="#fbcfe8" />
      <ellipse cx={156} cy={25} rx={2.3} ry={3} fill="#1e1b4b" />
      <circle cx={156.8} cy={24} r={0.9} fill="#ffffff" />
      {/* Corne */}
      <path d="M151 15 L163 -10 L158 17 Z" fill="#fcd34d" stroke="#d97706" strokeWidth={1.5} strokeLinejoin="round" />
      <path d="M153 9 L159 7 M155 2 L160 0 M157.5 -4 L161 -5" stroke="#d97706" strokeWidth={1.3} strokeLinecap="round" />
    </svg>
  );
}

// --- Pluie d'étoiles

type Star = { x: number; y: number; vx: number; vy: number; life: number; hue: number; size: number; rot: number; vr: number };

function drawStar(ctx: CanvasRenderingContext2D, s: Star) {
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.rot);
  ctx.globalAlpha = Math.max(0, s.life);
  ctx.fillStyle = `hsl(${s.hue} 95% 62%)`;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? s.size * 0.45 : s.size;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function Show({ y, onDone }: { y: number; onDone: () => void }) {
  const horse = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    playSounds();
    const cv = canvas.current!;
    const el = horse.current!;
    const ratio = window.devicePixelRatio || 1;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    cv.width = vw * ratio;
    cv.height = vh * ratio;
    const ctx = cv.getContext("2d")!;
    ctx.scale(ratio, ratio);
    const w = Math.min(Math.max(vw * 0.22, 200), 340);
    const h = w * 0.7;
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    const top = Math.min(Math.max(y - h * 0.6, 8), vh - h - 8);
    const stars: Star[] = [];
    const start = performance.now();
    let last = start;
    let frame = 0;

    const loop = (now: number) => {
      const dt = Math.min(50, now - last) / 16.7; // en « images » de 60 Hz
      last = now;
      const u = (now - start) / CROSS_MS;
      const running = u < 1;
      if (running) {
        const x = -w + (vw + w) * u;
        const bob = -Math.abs(Math.sin((Math.PI * (now - start)) / STEP_MS)) * h * 0.08;
        el.style.transform = `translate(${x}px, ${top + bob}px)`;
        // Les étoiles naissent derrière la queue
        for (let i = 0; i < 3; i++) {
          stars.push({
            x: x + w * 0.1 + (Math.random() - 0.5) * w * 0.08,
            y: top + bob + h * 0.5 + (Math.random() - 0.5) * h * 0.2,
            vx: -1 - Math.random() * 2,
            vy: -1.5 + Math.random() * 2,
            life: 1,
            hue: Math.random() * 360,
            size: 5 + Math.random() * 9,
            rot: Math.random() * Math.PI,
            vr: (Math.random() - 0.5) * 0.2,
          });
        }
      } else {
        el.style.visibility = "hidden";
      }
      ctx.clearRect(0, 0, vw, vh);
      for (let i = stars.length - 1; i >= 0; i--) {
        const s = stars[i];
        s.vy += 0.12 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vr * dt;
        s.life -= 0.011 * dt;
        if (s.life <= 0 || s.y > vh + 20) stars.splice(i, 1);
        else drawStar(ctx, s);
      }
      if (running || stars.length) frame = requestAnimationFrame(loop);
      else done.current();
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [y]);

  return (
    <div className="pointer-events-none fixed inset-0 z-[100] overflow-hidden" aria-hidden>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      <div ref={horse} className="absolute left-0 top-0" style={{ transform: "translate(-400px, 0)" }}>
        <UnicornSvg />
      </div>
    </div>
  );
}

export default function Unicorn() {
  const [run, setRun] = useState<{ id: number; y: number } | null>(null);
  useUnicornCode((_, y) => setRun((r) => r ?? { id: Date.now(), y }));
  return run ? <Show key={run.id} y={run.y} onDone={() => setRun(null)} /> : null;
}
