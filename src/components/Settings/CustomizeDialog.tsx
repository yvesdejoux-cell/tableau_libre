import type { ReactNode } from "react";
import {
  Blinds, Clapperboard, DraftingCompass, Eraser, Flashlight, Gauge, Hand, Highlighter, ImagePlus, Link2, MousePointer2,
  PaintBucket, Pen, Ruler, Settings2, Shapes, Stamp, Timer, Trash2, Type, UnfoldVertical, X,
} from "lucide-react";
import { SetSquareIcon } from "../Toolbar/FloatingToolbar";
import { HIDEABLE_TOOLS, useSettingsStore, type HideableTool } from "../../store/useSettingsStore";

const TOOL_META: Record<HideableTool, { label: string; icon: ReactNode }> = {
  select: { label: "Sélection", icon: <MousePointer2 size={20} /> },
  pan: { label: "Déplacer la page", icon: <Hand size={20} /> },
  text: { label: "Texte", icon: <Type size={20} /> },
  pen: { label: "Stylo", icon: <Pen size={20} /> },
  highlighter: { label: "Surligneur", icon: <Highlighter size={20} /> },
  eraser: { label: "Gomme", icon: <Eraser size={20} /> },
  shapes: { label: "Formes", icon: <Shapes size={20} /> },
  fill: { label: "Remplissage", icon: <PaintBucket size={20} /> },
  stamp: { label: "Tampon", icon: <Stamp size={20} /> },
  ruler: { label: "Règle", icon: <Ruler size={20} /> },
  square: { label: "Équerre", icon: <SetSquareIcon /> },
  protractor: { label: "Rapporteur", icon: <Gauge size={20} /> },
  compass: { label: "Compas", icon: <DraftingCompass size={20} /> },
  shade: { label: "Rideau", icon: <Blinds size={20} /> },
  spotlight: { label: "Projecteur", icon: <Flashlight size={20} /> },
  chrono: { label: "Chronomètre", icon: <Timer size={20} /> },
  image: { label: "Importer une image", icon: <ImagePlus size={20} /> },
  media: { label: "Vidéo ou son", icon: <Clapperboard size={20} /> },
  link: { label: "Lien vidéo", icon: <Link2 size={20} /> },
  clear: { label: "Tout effacer", icon: <Trash2 size={20} /> },
};

function Check(props: { checked: boolean; onChange: (v: boolean) => void; icon: ReactNode; label: string }) {
  return (
    <label
      className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-sm ${
        props.checked ? "border-blue-200 bg-blue-50/60 text-slate-800" : "border-slate-200 text-slate-400"
      }`}
    >
      <span className="shrink-0">{props.icon}</span>
      <span className="flex-1">{props.label}</span>
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
        className="h-5 w-5 shrink-0 accent-blue-600"
      />
    </label>
  );
}

/** Réglages de l'application, gardés sur cet ordinateur : ils ne dépendent pas du document ouvert. */
export default function CustomizeDialog({ onClose }: { onClose: () => void }) {
  const { tallPages, hiddenTools, setTallPages, setToolHidden, showAllTools } = useSettingsStore();

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-label="Personnaliser"
        className="flex max-h-full w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-6 py-4">
          <Settings2 size={22} className="text-slate-600" />
          <h2 className="text-lg font-semibold text-slate-800">Personnaliser</h2>
          <button
            type="button"
            aria-label="Fermer"
            title="Fermer"
            onClick={onClose}
            className="ml-auto flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X size={22} />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-4">
          <h3 className="mb-2 text-sm font-medium text-slate-500">Pages</h3>
          <Check
            checked={tallPages}
            onChange={setTallPages}
            icon={<UnfoldVertical size={20} />}
            label="Proposer les pages double hauteur (choix page par page, dans le panneau Pages)"
          />

          <div className="mb-2 mt-6 flex items-end gap-2">
            <h3 className="text-sm font-medium text-slate-500">Barre d'outils : décocher un outil pour le masquer</h3>
            <button
              type="button"
              onClick={showAllTools}
              disabled={!hiddenTools.length}
              className="ml-auto rounded-lg px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-40"
            >
              Tout réafficher
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {HIDEABLE_TOOLS.map((t) => (
              <Check
                key={t}
                checked={!hiddenTools.includes(t)}
                onChange={(v) => setToolHidden(t, !v)}
                icon={TOOL_META[t].icon}
                label={TOOL_META[t].label}
              />
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Annuler et Rétablir restent toujours affichés. Les raccourcis clavier des outils masqués fonctionnent encore.
          </p>
        </div>

        <div className="flex justify-end border-t border-slate-200 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-xl bg-blue-600 px-6 text-sm font-medium text-white shadow hover:bg-blue-700"
          >
            Terminé
          </button>
        </div>
      </div>
    </div>
  );
}
