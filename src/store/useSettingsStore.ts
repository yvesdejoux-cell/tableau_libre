import { create } from "zustand";

/**
 * Outils de la barre qu'on peut masquer depuis « Personnaliser ». Annuler et Rétablir n'y sont pas :
 * ils restent toujours visibles, pour qu'on ne se retrouve jamais sans moyen de revenir en arrière.
 */
export const HIDEABLE_TOOLS = [
  "select", "pan", "text", "pen", "highlighter", "eraser", "shapes", "fill", "stamp",
  "ruler", "square", "protractor", "compass", "shade", "spotlight", "chrono",
  "image", "media", "link", "clear",
] as const;
export type HideableTool = (typeof HIDEABLE_TOOLS)[number];

interface Settings {
  tallPages: boolean; // propose les pages double hauteur dans le panneau Pages
  hiddenTools: HideableTool[];
}

interface SettingsState extends Settings {
  setTallPages: (on: boolean) => void;
  setToolHidden: (tool: HideableTool, hidden: boolean) => void;
  showAllTools: () => void;
}

const STORAGE_KEY = "tableau-libre:reglages";
const DEFAULTS: Settings = { tallPages: false, hiddenTools: [] };

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Settings>;
    return {
      tallPages: raw.tallPages === true,
      hiddenTools: Array.isArray(raw.hiddenTools)
        ? raw.hiddenTools.filter((t): t is HideableTool => (HIDEABLE_TOOLS as readonly string[]).includes(t))
        : [],
    };
  } catch {
    return { ...DEFAULTS };
  }
}

function save(s: Settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ tallPages: s.tallPages, hiddenTools: s.hiddenTools }));
  } catch {
    // réglages gardés pour cette séance seulement
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  const update = (patch: Partial<Settings>) => {
    set(patch);
    save(get());
  };
  return {
    ...load(),
    setTallPages: (tallPages) => update({ tallPages }),
    setToolHidden: (tool, hidden) => {
      const rest = get().hiddenTools.filter((t) => t !== tool);
      update({ hiddenTools: hidden ? [...rest, tool] : rest });
    },
    showAllTools: () => update({ hiddenTools: [] }),
  };
});
