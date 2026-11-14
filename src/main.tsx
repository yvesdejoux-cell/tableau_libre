import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { localServerReady } from "./lib/localHttp";

// Tests de bout en bout (Playwright, dossier e2e) : accès aux stores, en développement seulement
if (import.meta.env.DEV) {
  void Promise.all([
    import("./store/useBoardStore"),
    import("./store/useViewStore"),
    import("./store/useWidgetStore"),
    import("./store/useModeStore"),
    import("./store/useSessionStore"),
  ]).then(([b, v, w, m, s]) => {
    (window as unknown as { __tl: object }).__tl = {
      board: b.useBoardStore,
      view: v.useViewStore,
      widgets: w.useWidgetStore,
      mode: m.useModeStore,
      session: s.useSessionStore,
    };
  });
}

// Version web : après une première visite, le tableau s'ouvre sans connexion (web/sw.js)
if (import.meta.env.MODE === "web" && "serviceWorker" in navigator) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

// Linux : l'adresse du serveur local doit être connue avant de donner un média du disque à un lecteur
void localServerReady().then(() =>
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  ),
);
