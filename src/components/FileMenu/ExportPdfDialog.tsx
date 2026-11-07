import { useState } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { PageThumb } from "../PageSorter/PageSorter";
import { useBoardStore } from "../../store/useBoardStore";
import type { Page } from "../../types";

type Choice = "current" | "custom" | "all";

/** Choix des feuilles à exporter : la feuille courante, une sélection, ou tout le document. */
export default function ExportPdfDialog(props: { onExport: (pages: Page[]) => void; onClose: () => void }) {
  const pages = useBoardStore((s) => s.pages);
  const currentPageId = useBoardStore((s) => s.currentPageId);
  const [choice, setChoice] = useState<Choice>("current");
  const [picked, setPicked] = useState<Set<string>>(() => new Set([currentPageId]));

  const chosen =
    choice === "all" ? pages : choice === "current" ? pages.filter((p) => p.id === currentPageId) : pages.filter((p) => picked.has(p.id));

  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const option = (value: Choice, label: string, hint: string) => (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 ${
        choice === value ? "border-blue-600 bg-blue-50" : "border-slate-200 hover:bg-slate-50"
      }`}
    >
      <input type="radio" name="export-choice" checked={choice === value} onChange={() => setChoice(value)} className="h-5 w-5 accent-blue-600" />
      <span className="flex-1 font-medium text-slate-800">{label}</span>
      <span className="text-sm text-slate-500">{hint}</span>
    </label>
  );

  const index = pages.findIndex((p) => p.id === currentPageId) + 1;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onPointerDown={props.onClose}>
      <div
        className="flex max-h-full w-full max-w-2xl flex-col rounded-2xl bg-white p-5 shadow-2xl"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && props.onClose()}
      >
        <h2 className="text-lg font-semibold text-slate-800">Exporter en PDF</h2>
        <div className="mt-3 flex flex-col gap-2">
          {option("current", "Feuille courante", `feuille ${index}`)}
          {option("custom", "Choix personnalisé", choice === "custom" ? `${picked.size} feuille${picked.size > 1 ? "s" : ""}` : "")}
          {option("all", "Document entier", `${pages.length} feuille${pages.length > 1 ? "s" : ""}`)}
        </div>

        {choice === "custom" && (
          <>
            <div className="mt-3 flex gap-2 text-sm">
              <button type="button" onClick={() => setPicked(new Set(pages.map((p) => p.id)))} className="rounded-lg px-2 py-1 text-blue-700 hover:bg-blue-50">
                Tout cocher
              </button>
              <button type="button" onClick={() => setPicked(new Set())} className="rounded-lg px-2 py-1 text-blue-700 hover:bg-blue-50">
                Tout décocher
              </button>
            </div>
            <div className="mt-1 grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3 overflow-y-auto p-1">
              {pages.map((p, i) => {
                const on = picked.has(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(p.id)}
                    className={`relative flex flex-col items-center gap-1 rounded-xl p-1.5 ${on ? "bg-blue-100 ring-2 ring-blue-600" : "hover:bg-slate-100"}`}
                  >
                    <PageThumb page={p} />
                    <span className="text-sm text-slate-700">Feuille {i + 1}</span>
                    <span
                      className={`absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-md border-2 ${
                        on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-400 bg-white"
                      }`}
                    >
                      {on && <Check size={16} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={props.onClose} className="h-11 rounded-xl px-4 font-medium text-slate-600 hover:bg-slate-100">
            Annuler
          </button>
          <button
            type="button"
            disabled={!chosen.length}
            onClick={() => props.onExport(chosen)}
            className="h-11 rounded-xl bg-blue-600 px-4 font-medium text-white disabled:opacity-40"
          >
            Exporter
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
