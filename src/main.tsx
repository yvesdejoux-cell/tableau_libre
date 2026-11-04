import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { localServerReady } from "./lib/localHttp";

// Linux : l'adresse du serveur local doit être connue avant de donner un média du disque à un lecteur
void localServerReady().then(() =>
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  ),
);
