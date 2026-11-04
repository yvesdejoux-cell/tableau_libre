import { invoke } from "@tauri-apps/api/core";
import { useSyncExternalStore } from "react";
import { IS_LINUX_APP } from "./files";

/**
 * Linux seulement : la page étant en `tauri://localhost`, WebKitGTK n'envoie pas de Referer au lecteur
 * YouTube intégré, qui affiche « erreur 153 ». Le lecteur passe alors par un relais local en
 * `http://127.0.0.1` (voir `src-tauri/src/youtube_relay.rs`). Ailleurs, rien ne change.
 */
let port: number | null | undefined = IS_LINUX_APP ? undefined : null; // undefined : pas encore connu
const listeners = new Set<() => void>();

if (port === undefined) {
  invoke<number | null>("youtube_relay_port")
    .catch(() => null)
    .then((p) => {
      port = p ?? null;
      listeners.forEach((l) => l());
    });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const YOUTUBE_EMBED = /^https:\/\/www\.youtube-nocookie\.com\/embed\/([\w-]+)\?rel=0(?:&start=(\d+))?$/;

/** Adresse à charger dans le cadre ; `relay` : port du relais, null sans relais, undefined en attente. */
export function relayedEmbed(src: string, relay: number | null | undefined): string {
  const m = YOUTUBE_EMBED.exec(src);
  if (!m || relay === null) return src;
  if (relay === undefined) return "about:blank";
  return `http://127.0.0.1:${relay}/youtube/${m[1]}${m[2] ? `?start=${m[2]}` : ""}`;
}

export function useEmbedSrc(src: string): string {
  return relayedEmbed(src, useSyncExternalStore(subscribe, () => port));
}
