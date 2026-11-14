import { create } from "zustand";

/**
 * Boîtes de message de la version web, dessinées par l'application (`AppDialog`) : celles du navigateur
 * (`alert`, `confirm`) sont petites, peu lisibles sur un TBI et sortent du plein écran.
 * La version bureau garde les boîtes du système.
 */
export type DialogKind = "info" | "warning" | "error";

export interface DialogRequest {
  id: number;
  kind: DialogKind;
  text: string;
  okLabel: string;
  cancelLabel?: string; // absent : simple message, un seul bouton
  resolve: (ok: boolean) => void;
}

export const useDialogStore = create<{ queue: DialogRequest[] }>(() => ({ queue: [] }));

let nextId = 1;

/** Affiche une boîte ; la réponse est `true` pour le bouton principal. Plusieurs demandes se suivent. */
export function askInApp(opts: Omit<DialogRequest, "id" | "resolve">): Promise<boolean> {
  return new Promise((resolve) => {
    useDialogStore.setState((s) => ({ queue: [...s.queue, { ...opts, id: nextId++, resolve }] }));
  });
}

export function answerDialog(id: number, ok: boolean) {
  const request = useDialogStore.getState().queue.find((d) => d.id === id);
  if (!request) return;
  useDialogStore.setState((s) => ({ queue: s.queue.filter((d) => d.id !== id) }));
  request.resolve(ok);
}
