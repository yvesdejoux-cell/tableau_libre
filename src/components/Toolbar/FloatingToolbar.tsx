import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Blinds, Timer, ChevronDown, ChevronUp, Circle, Clapperboard, DraftingCompass, Eraser, Flashlight, Gauge, Hand, Highlighter, PaintBucket, Stamp,
  ImagePlus, Link2, MousePointer2, RectangleHorizontal, MoveUpRight, Pen, Redo2, Ruler, Shapes, Slash, Square, Trash2, Type, Undo2,
} from "lucide-react";
import { DragGrip, EdgeTab, RetractButton } from "../FloatingBox/BoxControls";
import VideoLinkDialog from "../Video/VideoLinkDialog";
import StampPicker from "./StampPicker";
import { useChronoStore } from "../Timer/Chronometer";
import { STAMPS, stampUrl } from "../../lib/stamps";
import { useDraggable } from "../../hooks/useDraggable";
import { presets } from "../../lib/defaults";
import { importImageFiles } from "../../lib/importImage";
import { IS_TAURI } from "../../lib/files";
import { MEDIA_ACCEPT, importMediaFiles, pickAndImportMedia } from "../../lib/importVideo";
import { selectActiveText, selectColorTarget, selectCurrentPage, useBoardStore } from "../../store/useBoardStore";
import { useViewStore } from "../../store/useViewStore";
import { useWidgetStore } from "../../store/useWidgetStore";
import { useSettingsStore, type HideableTool } from "../../store/useSettingsStore";
import { SHAPE_TOOLS, isShapeTool, widthKeyOf, type HighlighterMode, type ShapeTool } from "../../types";

const COLORS = ["#111827", "#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#a855f7", "#ffffff"];

const SHAPE_META: Record<ShapeTool, { label: string; icon: ReactNode }> = {
  line: { label: "Ligne", icon: <Slash size={22} /> },
  arrow: { label: "Flèche", icon: <MoveUpRight size={22} /> },
  rect: { label: "Rectangle", icon: <Square size={22} /> },
  ellipse: { label: "Ellipse", icon: <Circle size={22} /> },
};

/** Surligneur : à main levée, ou zone rectangulaire / ronde posée d'un glissement. */
const HIGHLIGHTER_MODES: { mode: HighlighterMode; label: string; icon: ReactNode }[] = [
  { mode: "free", label: "Surligneur classique", icon: <Highlighter size={18} /> },
  { mode: "rect", label: "Surligner un rectangle", icon: <RectangleHorizontal size={18} /> },
  { mode: "ellipse", label: "Surligner un rond", icon: <Circle size={18} /> },
];

/** Équerre : triangle rectangle évidé (lucide n'en propose pas), dans le style de ses icônes. */
export function SetSquareIcon() {
  return (
    <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 3v18h17Z" />
      <path d="M8.5 11.5v5h5Z" />
    </svg>
  );
}

function ToolButton(props: {
  active?: boolean;
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  shortcut?: string; // touche du clavier, rappelée dans l'infobulle
}) {
  return (
    <button
      type="button"
      title={props.shortcut ? `${props.label} (${props.shortcut})` : props.label}
      aria-label={props.label}
      aria-pressed={props.active}
      disabled={props.disabled}
      onClick={props.onClick}
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-colors disabled:opacity-30 ${
        props.active ? "bg-blue-600 text-white shadow-sm shadow-blue-600/40" : "text-slate-700 hover:bg-slate-100 active:bg-slate-200"
      }`}
    >
      {props.children}
    </button>
  );
}

export default function FloatingToolbar() {
  const drag = useDraggable("outils", () => ({ x: 24, y: 80 }), { shrinks: true });
  const [lastShape, setLastShape] = useState<ShapeTool>("rect");
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [stampAnchor, setStampAnchor] = useState<DOMRect | null>(null);

  const s = useBoardStore();
  const hiddenTools = useSettingsStore((st) => st.hiddenTools);
  const shown = (t: HideableTool) => !hiddenTools.includes(t); // décoché dans « Personnaliser » : masqué
  const hasObjects = useBoardStore((st) => selectCurrentPage(st).objects.some((o) => !o.locked)); // les verrouillés restent
  const widthKey = widthKeyOf(s.tool);
  const shapeActive = isShapeTool(s.tool);
  const activeText = useBoardStore(selectActiveText);
  const textControls = s.tool === "text" || !!activeText;
  const colorTarget = useBoardStore(selectColorTarget);
  const shownColor = colorTarget?.color ?? s.color;

  const scale = useViewStore((st) => st.s);
  // Épaisseur à l'écran ; si la plus grande (`top`) ne tient pas dans le bouton, toutes sont réduites d'autant
  const dot = (w: number, top: number) => Math.max(3, w * scale * Math.min(1, 24 / (top * scale)));

  const rulerOn = useWidgetStore((st) => st.widgets.some((w) => w.type === "ruler"));
  const shadeOn = useWidgetStore((st) => st.widgets.some((w) => w.type === "shade"));
  const squareOn = useWidgetStore((st) => st.widgets.some((w) => w.type === "square"));
  const protractorOn = useWidgetStore((st) => st.widgets.some((w) => w.type === "protractor"));
  const compassOn = useWidgetStore((st) => st.widgets.some((w) => w.type === "compass"));
  const spotlightOn = useWidgetStore((st) => st.widgets.some((w) => w.type === "spotlight"));
  const toggleSpotlight = useWidgetStore((st) => st.toggleSpotlight);
  const toggleRuler = useWidgetStore((st) => st.toggleRuler);
  const toggleShade = useWidgetStore((st) => st.toggleShade);
  const toggleSquare = useWidgetStore((st) => st.toggleSquare);
  const toggleProtractor = useWidgetStore((st) => st.toggleProtractor);
  const toggleCompass = useWidgetStore((st) => st.toggleCompass);
  const chronoOn = useChronoStore((st) => st.open);
  const toggleChrono = useChronoStore((st) => st.toggle);

  // Petite fenêtre : la barre défile, sans barre de défilement ; un repère signale les outils cachés
  const [more, setMore] = useState({ up: false, down: false });
  const box = drag.box;
  const measure = () => {
    if (!box) return;
    const up = box.scrollTop > 4;
    const down = box.scrollTop + box.clientHeight < box.scrollHeight - 4;
    setMore((m) => (m.up === up && m.down === down ? m : { up, down }));
  };
  useLayoutEffect(measure); // le contenu change avec l'outil choisi
  useLayoutEffect(() => {
    if (!box) return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    box.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      box.removeEventListener("scroll", measure);
    };
  }, [box]);
  const scrollBy = (dir: 1 | -1) => box?.scrollBy({ top: dir * box.clientHeight * 0.7, behavior: "smooth" });

  return (
    <>
    <EdgeTab drag={drag} id="outils" name="la barre d'outils" icon={<Pen size={20} />} />
    <div
      {...drag.boxProps}
      data-ui
      className="fixed z-50 w-[80px] select-none overflow-y-auto overflow-x-hidden rounded-2xl border border-slate-200 bg-white/95 p-1.5 shadow-xl backdrop-blur"
      style={{
        ...drag.boxProps.style,
        maxHeight: `calc(100vh - ${drag.pos.y}px - 12px)`,
        touchAction: "pan-y",
        scrollbarWidth: "none", // une barre de défilement mangerait la largeur des boutons
      }}
    >
      {/* Poignée de déplacement + bouton pour rentrer la barre : toujours atteignables, même barre défilée */}
      <div className="sticky -top-1.5 z-10 -mx-1.5 -mt-1.5 flex flex-col items-center rounded-t-2xl bg-white px-1.5 pt-1.5">
        <DragGrip handlers={drag.handlers} className="h-8 w-full" />
        <RetractButton drag={drag} name="la barre d'outils" className="h-8 w-full" />
        {more.up && (
          <button type="button" tabIndex={-1} aria-label="Outils précédents" title="Outils précédents" onClick={() => scrollBy(-1)} className="tl-more absolute inset-x-0 top-full flex h-6 items-start justify-center bg-gradient-to-b from-white to-transparent text-slate-500">
            <ChevronUp size={16} />
          </button>
        )}
      </div>

        <div className="mt-1 flex flex-col items-center gap-1">
          {shown("select") && (
            <ToolButton label="Sélection" shortcut="V" active={s.tool === "select"} onClick={() => s.setTool("select")}>
              <MousePointer2 size={24} />
            </ToolButton>
          )}
          {shown("pan") && (
            <ToolButton label="Déplacer la page" shortcut="M, ou Espace maintenu" active={s.tool === "pan"} onClick={() => s.setTool("pan")}>
              <Hand size={24} />
            </ToolButton>
          )}
          {shown("text") && (
            <ToolButton label="Texte" shortcut="T" active={s.tool === "text"} onClick={() => s.setTool("text")}>
              <Type size={24} />
            </ToolButton>
          )}
          {shown("pen") && (
            <ToolButton label="Stylo" shortcut="S" active={s.tool === "pen"} onClick={() => s.setTool("pen")}>
              <Pen size={24} />
            </ToolButton>
          )}
          {shown("highlighter") && (
            <ToolButton label="Surligneur" shortcut="F" active={s.tool === "highlighter"} onClick={() => s.setTool("highlighter")}>
              <Highlighter size={24} />
            </ToolButton>
          )}
          {shown("eraser") && (
            <ToolButton label="Gomme" shortcut="G" active={s.tool === "eraser"} onClick={() => s.setTool("eraser")}>
              <Eraser size={24} />
            </ToolButton>
          )}
          {shown("shapes") && (
            <ToolButton
              label="Formes"
              shortcut="R"
              active={shapeActive}
              onClick={() => s.setTool(shapeActive ? s.tool : lastShape)}
            >
              <Shapes size={24} />
            </ToolButton>
          )}

          {shown("fill") && (
            <ToolButton label="Remplissage" shortcut="P" active={s.tool === "fill"} onClick={() => s.setTool("fill")}>
              <PaintBucket size={24} />
            </ToolButton>
          )}

          {shown("stamp") && (
            <ToolButton label="Tampon" active={s.tool === "stamp"} onClick={() => s.setTool("stamp")}>
              <Stamp size={24} />
            </ToolButton>
          )}

          {s.tool === "stamp" && (
            <button
              type="button"
              data-stamp-button
              title={`Choisir le tampon (${STAMPS.find((x) => x.id === s.stamp)?.label})`}
              aria-label="Choisir le tampon"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setStampAnchor((cur) => (cur ? null : r));
              }}
              className={`mt-1 flex h-12 w-full items-center justify-center rounded-lg ${stampAnchor ? "bg-blue-100" : "bg-slate-50 hover:bg-slate-100"}`}
            >
              <img src={stampUrl(s.stamp)} alt="" className="h-9 w-9" draggable={false} />
            </button>
          )}
          {s.tool === "stamp" && stampAnchor && (
            <StampPicker
              anchor={stampAnchor}
              value={s.stamp}
              size={s.stampSize}
              onPick={(id) => {
                s.setStamp(id);
                setStampAnchor(null);
              }}
              onSize={s.setStampSize}
              onClose={() => setStampAnchor(null)}
            />
          )}

          {s.tool === "highlighter" && (
            <div className="grid w-full grid-cols-3 gap-0.5 pt-1">
              {HIGHLIGHTER_MODES.map((m) => (
                <button
                  key={m.mode}
                  type="button"
                  title={m.label}
                  aria-label={m.label}
                  aria-pressed={s.highlighterMode === m.mode}
                  onClick={() => s.setHighlighterMode(m.mode)}
                  className={`flex h-[30px] items-center justify-center rounded-lg ${
                    s.highlighterMode === m.mode ? "bg-blue-100 text-blue-700" : "text-slate-500 hover:bg-slate-100"
                  }`}
                >
                  {m.icon}
                </button>
              ))}
            </div>
          )}

          {s.tool === "eraser" && (
            <div className="flex w-full flex-col gap-1 pt-1">
              {(["object", "pixel"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => s.setEraserMode(m)}
                  className={`rounded-lg py-1.5 text-xs font-medium ${
                    s.eraserMode === m ? "bg-blue-100 text-blue-700" : "text-slate-500 hover:bg-slate-100"
                  }`}
                >
                  {m === "object" ? "Objet" : "Pixels"}
                </button>
              ))}
            </div>
          )}

          {shapeActive && (
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              {SHAPE_TOOLS.map((sh) => (
                <button
                  key={sh}
                  type="button"
                  title={SHAPE_META[sh].label}
                  aria-label={SHAPE_META[sh].label}
                  onClick={() => {
                    setLastShape(sh);
                    s.setTool(sh);
                  }}
                  className={`flex h-[30px] w-[30px] items-center justify-center rounded-lg ${
                    s.tool === sh ? "bg-blue-100 text-blue-700" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {SHAPE_META[sh].icon}
                </button>
              ))}
            </div>
          )}

          <hr className="my-1 w-full border-slate-200" />

          {/* Couleurs */}
          {(textControls || colorTarget || (s.tool !== "select" && s.tool !== "pan" && s.tool !== "eraser" && s.tool !== "stamp")) && (
            <div data-text-ui className="flex w-full flex-col items-center">
              <div className="grid grid-cols-2 gap-1.5">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Couleur ${c}`}
                    onClick={() => s.setColor(c)}
                    className={`h-[30px] w-[30px] rounded-full border ${
                      shownColor === c ? "ring-2 ring-blue-600 ring-offset-1" : "border-slate-300"
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <label className="mt-1 flex h-8 w-full cursor-pointer items-center justify-center rounded-lg text-[11px] text-slate-500 hover:bg-slate-100">
                Autre
                <input type="color" value={shownColor} onChange={(e) => s.setColor(e.target.value)} className="sr-only" />
              </label>
            </div>
          )}

          {/* Épaisseurs */}
          {widthKey && !(s.tool === "highlighter" && s.highlighterMode !== "free") && (
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              {presets(s.baseWidths[widthKey]).map((w, _, all) => (
                <button
                  key={w}
                  type="button"
                  aria-label={`Épaisseur ${w}`}
                  onClick={() => s.setWidth(widthKey, w)}
                  className={`flex h-[30px] w-[30px] items-center justify-center rounded-lg ${
                    s.widths[widthKey] === w ? "bg-blue-100" : "hover:bg-slate-100"
                  }`}
                >
                  <span
                    className="rounded-full bg-slate-800"
                    style={{
                      width: dot(w, all[all.length - 1]),
                      height: dot(w, all[all.length - 1]),
                      opacity: s.tool === "highlighter" ? 0.5 : 1,
                    }}
                  />
                </button>
              ))}
            </div>
          )}

          <hr className="my-1 w-full border-slate-200" />

          {shown("ruler") && (
            <ToolButton label="Règle" active={rulerOn} onClick={toggleRuler}>
              <Ruler size={22} />
            </ToolButton>
          )}
          {shown("square") && (
            <ToolButton label="Équerre" active={squareOn} onClick={toggleSquare}>
              <SetSquareIcon />
            </ToolButton>
          )}
          {shown("protractor") && (
            <ToolButton label="Rapporteur" active={protractorOn} onClick={toggleProtractor}>
              <Gauge size={22} />
            </ToolButton>
          )}
          {shown("compass") && (
            <ToolButton label="Compas" active={compassOn} onClick={toggleCompass}>
              <DraftingCompass size={22} />
            </ToolButton>
          )}
          {shown("shade") && (
            <ToolButton label="Rideau" active={shadeOn} onClick={toggleShade}>
              <Blinds size={22} />
            </ToolButton>
          )}
          {shown("spotlight") && (
            <ToolButton label="Projecteur" active={spotlightOn} onClick={toggleSpotlight}>
              <Flashlight size={22} />
            </ToolButton>
          )}
          {shown("chrono") && (
            <ToolButton label="Chronomètre" active={chronoOn} onClick={toggleChrono}>
              <Timer size={22} />
            </ToolButton>
          )}

          {shown("image") && (
            <ToolButton label="Importer une image" onClick={() => fileRef.current?.click()}>
              <ImagePlus size={22} />
            </ToolButton>
          )}
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/svg+xml,.png,.jpg,.jpeg,.svg"
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = ""; // permet de réimporter le même fichier
              if (files.length) void importImageFiles(files);
            }}
          />
          {shown("media") && (
            <ToolButton
              label="Importer une vidéo ou un son"
              onClick={() => (IS_TAURI ? void pickAndImportMedia() : videoRef.current?.click())}
            >
              <Clapperboard size={22} />
            </ToolButton>
          )}
          <input
            ref={videoRef}
            type="file"
            multiple
            accept={MEDIA_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length) void importMediaFiles(files);
            }}
          />
          {shown("link") && (
            <ToolButton label="Insérer un lien vidéo" onClick={() => setLinkOpen(true)}>
              <Link2 size={22} />
            </ToolButton>
          )}
          {linkOpen && <VideoLinkDialog onClose={() => setLinkOpen(false)} />}

          <ToolButton label="Annuler" shortcut="Ctrl+Z" onClick={s.undo} disabled={!s.past.length}>
            <Undo2 size={22} />
          </ToolButton>
          <ToolButton label="Rétablir" shortcut="Ctrl+Y" onClick={s.redo} disabled={!s.future.length}>
            <Redo2 size={22} />
          </ToolButton>
          {shown("clear") && (
            <ToolButton label="Tout effacer" onClick={s.clear} disabled={!hasObjects}>
              <Trash2 size={22} />
            </ToolButton>
          )}
        </div>
        {more.down && (
          <button type="button" tabIndex={-1} aria-label="Outils suivants" title="Outils suivants" onClick={() => scrollBy(1)} className="tl-more sticky -bottom-1.5 z-10 -mx-1.5 -mb-1.5 -mt-8 flex h-8 w-[calc(100%+12px)] items-end justify-center rounded-b-2xl bg-gradient-to-t from-white via-white/90 to-transparent pb-0.5 text-slate-500">
            <ChevronDown size={16} />
          </button>
        )}
    </div>
    </>
  );
}
