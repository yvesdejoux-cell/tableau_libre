import { invoke } from "@tauri-apps/api/core";
import { IS_TAURI } from "./files";

// Polices livrées avec le logiciel (licence OFL) : disponibles partout, sans connexion.
import "@fontsource/andika/400.css";
import "@fontsource/andika/700.css";
import "@fontsource/playwrite-fr-moderne/400.css";
import "@fontsource/playwrite-fr-trad/400.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "@fontsource/opendyslexic/400.css";
import "@fontsource/opendyslexic/700.css";

/** Polices proposées en premier. `font` absent = police par défaut (Arial). */
export const SCHOOL_FONTS: { font?: string; label: string }[] = [
  { label: "Arial" },
  { font: "Andika", label: "Script (Andika)" },
  { font: "Playwrite FR Moderne", label: "Cursive moderne" },
  { font: "Playwrite FR Trad", label: "Cursive traditionnelle" },
  { font: "Atkinson Hyperlegible", label: "Très lisible" },
  { font: "OpenDyslexic", label: "OpenDyslexic" },
];

const BUNDLED = SCHOOL_FONTS.flatMap((f) => (f.font ? [f.font] : []));

/** Nom à afficher pour une police (celui de la sélection scolaire si elle en fait partie). */
export const fontLabel = (font?: string) =>
  SCHOOL_FONTS.find((f) => f.font === font)?.label ?? font ?? "Arial";

/** Charge les polices livrées : le canvas ne les utilise qu'une fois chargées. */
export function preloadBundledFonts(): Promise<unknown> {
  return Promise.allSettled(BUNDLED.map((f) => document.fonts.load(`48px "${f}"`)));
}

/** Attend les polices utilisées par ces textes (avant un export, par exemple). */
export async function loadFonts(fonts: (string | undefined)[]): Promise<void> {
  const uniq = [...new Set(fonts.filter((f): f is string => !!f))];
  await Promise.allSettled(
    uniq.flatMap((f) => [document.fonts.load(`48px "${f}"`), document.fonts.load(`bold 48px "${f}"`)])
  );
}

// Polices courantes, pour le navigateur qui ne donne pas la liste de celles installées
const COMMON = [
  "Arial", "Arial Black", "Calibri", "Cambria", "Comic Sans MS", "Courier New", "Georgia", "Impact",
  "Segoe Print", "Segoe Script", "Segoe UI", "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana",
];

let cache: Promise<string[]> | null = null;

/** Toutes les polices installées sur l'ordinateur (liste lue une fois). */
export function systemFonts(): Promise<string[]> {
  cache ??= (async () => {
    if (IS_TAURI) {
      try {
        return await invoke<string[]>("system_fonts");
      } catch {
        /* liste indisponible : polices courantes */
      }
    }
    return COMMON.filter((f) => document.fonts.check(`16px "${f}"`));
  })();
  return cache;
}
