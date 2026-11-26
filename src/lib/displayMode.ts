import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { nanoid } from "nanoid";
import { selectCurrentPage, useBoardStore } from "../store/useBoardStore";
import { useModeStore } from "../store/useModeStore";
import { useViewStore } from "../store/useViewStore";
import type { Page, Tool } from "../types";
import { IS_TAURI, showError } from "./files";
import { PAGE_W, pageHeight } from "./view";

/**
 * Deux modes d'affichage :
 * - tableau blanc : plein écran, le document ;
 * - caché : la fenêtre devient transparente et reste au premier plan ; on voit le bureau et on annote
 *   par-dessus, sur une page à part, effacée au retour. Avec l'outil Sélection, les clics traversent.
 * Le document est mis de côté pendant le mode caché : enregistrement, sauvegarde automatique et
 * marque « modifié » ne voient pas la page du bureau.
 */

interface Stash {
  pages: Page[];
  currentPageId: string;
  past: ReturnType<typeof useBoardStore.getState>["past"];
  future: ReturnType<typeof useBoardStore.getState>["future"];
  tool: Tool;
  view: { s: number; x: number; y: number; fitted: boolean };
}

let stash: Stash | null = null;

export async function enterHidden() {
  const mode = useModeStore.getState();
  if (mode.mode === "hidden") return;
  const b = useBoardStore.getState();
  if (b.editingId) b.endTextEdit();
  const s = useBoardStore.getState();
  const v = useViewStore.getState();
  stash = {
    pages: s.pages,
    currentPageId: s.currentPageId,
    past: s.past,
    future: s.future,
    tool: s.tool,
    view: { s: v.s, x: v.x, y: v.y, fitted: v.fitted },
  };
  const desk: Page = { id: nanoid(), objects: [], background: "blank" };
  useModeStore.setState({ swapping: true });
  useBoardStore.setState({
    pages: [desk],
    currentPageId: desk.id,
    past: [],
    future: [],
    selectedId: null,
    interactingId: null,
    tool: "select", // on voit et on utilise aussitôt l'application du dessous
  });
  useModeStore.setState({ mode: "hidden", swapping: false, capture: null, shot: null });
  useViewStore.getState().fit();
  if (IS_TAURI) await invoke("set_hidden_window", { hidden: true }).catch(() => {});
}

export async function exitHidden() {
  if (useModeStore.getState().mode !== "hidden" || !stash) return;
  const b = useBoardStore.getState();
  if (b.editingId) b.endTextEdit();
  const { capture } = useModeStore.getState();
  const st = stash;
  stash = null;

  useModeStore.setState({ swapping: true });
  useBoardStore.setState({
    pages: st.pages,
    currentPageId: st.currentPageId,
    past: st.past,
    future: st.future,
    selectedId: null,
    interactingId: null,
    tool: st.tool,
  });
  useViewStore.setState(st.view);
  useModeStore.setState({ mode: "board", swapping: false, capture: null, shot: null, uiHidden: false });
  if (IS_TAURI) {
    await invoke("set_passthrough", { enabled: false, rects: [] }).catch(() => {});
    await invoke("set_hidden_window", { hidden: false }).catch(() => {});
  }
  if (capture) placeCapture(capture);
}

/** Colle la capture sur la page active, à la place et à la taille qu'elle avait à l'écran. */
function placeCapture(c: NonNullable<ReturnType<typeof useModeStore.getState>["capture"]>) {
  const { s, x, y } = useViewStore.getState();
  let w = c.rect.w / s;
  let h = c.rect.h / s;
  const ph = pageHeight(selectCurrentPage(useBoardStore.getState()));
  const k = Math.min(1, PAGE_W / w, ph / h); // réduite seulement si elle dépasse la page
  w *= k;
  h *= k;
  const px = Math.min(Math.max(0, (c.rect.x - x) / s), PAGE_W - w);
  const py = Math.min(Math.max(0, (c.rect.y - y) / s), ph - h);
  const id = nanoid();
  const board = useBoardStore.getState();
  board.addObject({ id, kind: "image", src: c.src, x: px, y: py, w, h, scaleX: 1, scaleY: 1, rotation: 0 });
  if (board.tool === "select") board.select(id);
}

/** Bouton − : réduit la fenêtre dans la barre des tâches. */
export async function minimizeApp() {
  if (IS_TAURI) await getCurrentWindow().minimize();
}

/** Bouton × : fermeture normale (avec la question s'il reste des modifications). */
export async function closeApp() {
  if (IS_TAURI) await getCurrentWindow().close();
  else window.close();
}

const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));

/** Capture : boîtes d'outils masquées, image de tout l'écran, puis cadrage de la zone. */
export async function startCapture() {
  if (!IS_TAURI) return;
  useModeStore.setState({ uiHidden: true });
  try {
    await frame();
    await frame();
    await new Promise((r) => setTimeout(r, 120)); // le temps que l'écran soit redessiné sans les outils
    const buf = new Uint8Array(await invoke<ArrayBuffer>("capture_screen"));
    const head = new DataView(buf.buffer, buf.byteOffset, 16);
    const [w, h, ox, oy] = [0, 4, 8, 12].map((o) => head.getInt32(o, true));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(buf.buffer, buf.byteOffset + 16, w * h * 4), w, h), 0, 0);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    const url = blob ? URL.createObjectURL(blob) : "";
    useModeStore.setState({ shot: { canvas, url, ox, oy, scale: window.devicePixelRatio || 1 } });
  } catch (e) {
    await showError(e instanceof Error ? e.message : String(e || "Capture impossible."));
  } finally {
    useModeStore.setState({ uiHidden: false });
  }
}

export function cancelCapture() {
  const { shot } = useModeStore.getState();
  if (shot?.url) URL.revokeObjectURL(shot.url);
  useModeStore.setState({ shot: null });
}

/** Zone choisie (pixels CSS de la fenêtre) : on la découpe ; une nouvelle capture remplace la précédente. */
export function finishCapture(rect: { x: number; y: number; w: number; h: number }) {
  const { shot } = useModeStore.getState();
  if (!shot) return;
  const sx = Math.round(shot.ox + rect.x * shot.scale);
  const sy = Math.round(shot.oy + rect.y * shot.scale);
  const sw = Math.max(1, Math.round(rect.w * shot.scale));
  const sh = Math.max(1, Math.round(rect.h * shot.scale));
  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  out.getContext("2d")!.drawImage(shot.canvas, sx, sy, sw, sh, 0, 0, sw, sh);
  cancelCapture();
  useModeStore.setState({
    capture: { src: out.toDataURL("image/png"), rect },
    notice: "Capture prête : elle sera collée sur la page en revenant au tableau.",
  });
}

/**
 * Clics traversants (version bureau, mode caché) : avec l'outil Sélection, la fenêtre ne garde les clics
 * que sur les boîtes d'outils et les instruments ; ailleurs, ils vont à l'application du dessous.
 */
export function startPassthroughSync(): () => void {
  if (!IS_TAURI) return () => {};
  let last = "";
  const tick = () => {
    const m = useModeStore.getState();
    const b = useBoardStore.getState();
    const enabled = m.mode === "hidden" && !m.shot && b.tool === "select" && !b.editingId && !b.interactingId;
    const rects = enabled
      ? [...document.querySelectorAll<HTMLElement>("[data-ui], [data-text-ui], .pointer-events-auto")]
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.height > 0)
          .map((r) => [r.x, r.y, r.width, r.height].map(Math.round))
      : [];
    const key = JSON.stringify([enabled, rects]);
    if (key === last) return;
    last = key;
    void invoke("set_passthrough", { enabled, rects }).catch(() => {});
  };
  const id = window.setInterval(tick, 150);
  tick();
  return () => window.clearInterval(id);
}
