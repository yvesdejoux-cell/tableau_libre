import { useEffect, useRef } from "react";
import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import { answerDialog, useDialogStore, type DialogKind } from "../../lib/dialogs";

const ICONS: Record<DialogKind, { icon: React.ReactNode; tone: string }> = {
  info: { icon: <Info size={24} />, tone: "bg-blue-50 text-blue-700" },
  warning: { icon: <TriangleAlert size={24} />, tone: "bg-amber-50 text-amber-700" },
  error: { icon: <CircleAlert size={24} />, tone: "bg-red-50 text-red-700" },
};

/** Boîte de message ou de confirmation (version web) ; voir `lib/dialogs.ts`. */
export default function AppDialog() {
  const request = useDialogStore((s) => s.queue[0]);
  const okRef = useRef<HTMLButtonElement>(null);
  const id = request?.id;

  // Le bouton principal reçoit le clavier ; à la fermeture, il revient là où il était
  useEffect(() => {
    if (id === undefined) return;
    const before = document.activeElement as HTMLElement | null;
    okRef.current?.focus();
    return () => before?.focus?.();
  }, [id]);

  if (!request) return null;
  const { icon, tone } = ICONS[request.kind];
  const dismiss = () => answerDialog(request.id, !request.cancelLabel); // un simple message n'a qu'une réponse

  return (
    <div
      data-ui
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-4"
      onKeyDown={(e) => {
        e.stopPropagation(); // pas de raccourci du tableau (Suppr, Ctrl+Z…) sous une question
        if (e.key === "Escape") dismiss();
        if (e.key === "Tab" && !request.cancelLabel) e.preventDefault(); // un seul bouton : le clavier y reste
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-describedby="app-dialog-text"
        className="tl-pop w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
      >
        <div className="flex gap-4">
          <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${tone}`}>{icon}</div>
          <p id="app-dialog-text" className="max-h-[60vh] min-w-0 flex-1 select-text overflow-y-auto whitespace-pre-line break-words pt-2.5 text-base leading-relaxed text-slate-800">
            {request.text}
          </p>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          {request.cancelLabel && (
            <button
              type="button"
              onClick={() => answerDialog(request.id, false)}
              className="h-12 min-w-24 rounded-xl px-5 text-sm font-medium text-slate-600 hover:bg-slate-100 active:bg-slate-200"
            >
              {request.cancelLabel}
            </button>
          )}
          <button
            ref={okRef}
            type="button"
            onClick={() => answerDialog(request.id, true)}
            className="h-12 min-w-24 rounded-xl bg-blue-600 px-5 text-sm font-medium text-white shadow hover:bg-blue-700 active:bg-blue-800"
          >
            {request.okLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
