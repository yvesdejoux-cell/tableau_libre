// Version web de Tableau Libre (`npm run build:web`, dossier dist-web) : ce que le site ajoute à la
// version bureau. Politique de sécurité de la page, fichiers du dossier web/static (icônes, manifeste,
// .htaccess) et service worker pour retrouver le tableau sans connexion.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const STATIC = join(HERE, "static");

/**
 * Ce que la page a le droit de charger. Scripts : uniquement ceux du site (plus WebAssembly, pour la
 * conversion des vidéos). Cadres : uniquement les lecteurs vidéo prévus. Rien d'autre ne sort du site.
 */
export const WEB_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://geo.dailymotion.com",
  "worker-src 'self' blob:",
  "connect-src 'self' blob: data:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

/** Mis en cache dès l'installation ; le reste (polices, conversion vidéo) l'est à son premier usage. */
const PRECACHED = /\.(html|js|css|png|webmanifest)$/;
const MAX_PRECACHED = 3 * 1024 * 1024;

const sizeOf = (item) => (item.type === "chunk" ? item.code.length : item.source.length);

export function webApp() {
  return {
    name: "tableau-libre-web",

    transformIndexHtml(html) {
      return html.replace(
        "<!-- web -->",
        [
          `<meta http-equiv="Content-Security-Policy" content="${WEB_CSP}" />`,
          `<link rel="manifest" href="./manifest.webmanifest" />`,
          `<link rel="apple-touch-icon" href="./icon-192.png" />`,
        ].join("\n    "),
      );
    },

    generateBundle(_options, bundle) {
      const files = ["./", "favicon.png", "demarrage.css"];
      for (const name of readdirSync(STATIC)) {
        this.emitFile({ type: "asset", fileName: name, source: readFileSync(join(STATIC, name)) });
        if (PRECACHED.test(name)) files.push(name);
      }
      for (const [name, item] of Object.entries(bundle)) {
        if (PRECACHED.test(name) && name !== "index.html" && sizeOf(item) <= MAX_PRECACHED) files.push(name);
      }
      files.sort();
      // Le nom du cache change dès qu'un fichier change : l'ancien cache est alors retiré
      const version = createHash("sha256").update(JSON.stringify(files)).digest("hex").slice(0, 12);
      const source = readFileSync(join(HERE, "sw.js"), "utf8")
        .replace('"__VERSION__"', JSON.stringify(version))
        .replace('"__FILES__"', JSON.stringify(files));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}
