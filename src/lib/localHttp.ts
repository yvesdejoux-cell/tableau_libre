import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { useSyncExternalStore } from "react";
import { IS_LINUX_APP } from "./files";

/**
 * Linux seulement : serveur HTTP local de l'application (voir `src-tauri/src/local_http.rs`).
 * - Lecteur YouTube : la page étant en `tauri://localhost`, WebKitGTK n'envoie pas de Referer et
 *   YouTube affiche « erreur 153 » ; le lecteur passe par une page de ce serveur.
 * - Médias du disque : les lecteurs de WebKitGTK ne lisent pas les adresses `asset://`.
 * Ailleurs (Windows), rien ne change : adresses directes et `asset`.
 */
export interface LocalServer {
  port: number;
  token: string;
}

let server: LocalServer | null | undefined = IS_LINUX_APP ? undefined : null; // undefined : pas encore connu
const listeners = new Set<() => void>();

const ready: Promise<void> =
  server === undefined
    ? invoke<LocalServer | null>("local_server")
        .catch(() => null)
        .then((s) => {
          server = s ?? null;
          listeners.forEach((l) => l());
        })
    : Promise.resolve();

/** À attendre avant de donner aux lecteurs des médias du disque. */
export const localServerReady = () => ready;

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const YOUTUBE_EMBED = /^https:\/\/www\.youtube-nocookie\.com\/embed\/([\w-]+)\?rel=0(?:&start=(\d+))?$/;

/** Adresse à charger dans le cadre ; `s` : serveur, null sans serveur, undefined en attente. */
export function relayedEmbed(src: string, s: LocalServer | null | undefined): string {
  const m = YOUTUBE_EMBED.exec(src);
  if (!m || s === null) return src;
  if (s === undefined) return "about:blank";
  return `http://127.0.0.1:${s.port}/youtube/${m[1]}${m[2] ? `?start=${m[2]}` : ""}`;
}

export function useEmbedSrc(src: string): string {
  return relayedEmbed(src, useSyncExternalStore(subscribe, () => server));
}

export function servedMediaSrc(path: string, s: LocalServer): string {
  return `http://127.0.0.1:${s.port}/media/${s.token}/${encodeURIComponent(path)}`;
}

/** Adresse d'un fichier du disque pour un lecteur `<video>` ou `<audio>` (pas pour `fetch`). */
export function playableFileSrc(path: string): string {
  return server ? servedMediaSrc(path, server) : convertFileSrc(path);
}
