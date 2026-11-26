import { ExternalLink, Info, X } from "lucide-react";
import { APP_NAME, APP_VERSION } from "../../lib/app";
import { openExternal } from "../../lib/files";

const SOURCE_URL = "https://github.com/yvesdejoux-cell/tableau_libre";
const LICENSE_URL = "https://www.gnu.org/licenses/gpl-3.0.html";

function Link(props: { url: string; label: string }) {
  return (
    <button
      type="button"
      onClick={() => void openExternal(props.url)}
      className="inline-flex items-center gap-1.5 font-medium text-blue-700 underline-offset-2 hover:underline"
    >
      {props.label}
      <ExternalLink size={14} />
    </button>
  );
}

/** Nom, version, licence et code source : ce que la GPL demande de rendre visible dans le logiciel. */
export default function AboutDialog({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-label={`À propos de ${APP_NAME}`}
        className="flex max-h-full w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-6 py-4">
          <Info size={22} className="text-slate-600" />
          <h2 className="text-lg font-semibold text-slate-800">À propos</h2>
          <button
            type="button"
            aria-label="Fermer"
            title="Fermer"
            onClick={onClose}
            className="ml-auto flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X size={22} />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-slate-700">
          <div>
            <p className="text-xl font-semibold text-slate-900">{APP_NAME}</p>
            <p className="text-slate-500">Version {APP_VERSION}</p>
          </div>
          <p>Tableau blanc interactif libre pour la classe.</p>
          <p>© 2026 Yves Dejoux</p>
          <p>
            Ce logiciel est libre : vous pouvez le redistribuer et le modifier selon les termes de la licence publique
            générale GNU (GNU GPL), version 3, publiée par la Free Software Foundation.
          </p>
          <p>
            Il est distribué dans l'espoir d'être utile, mais <strong>sans aucune garantie</strong>, pas même la garantie
            implicite de qualité marchande ou d'adéquation à un usage particulier. Voir la licence pour plus de détails.
          </p>
          <p>Il contient FFmpeg (bibliothèque @ffmpeg/core), lui aussi distribué sous licence GPL.</p>
          <div className="flex flex-col items-start gap-2">
            <Link url={LICENSE_URL} label="Lire la licence GNU GPL version 3" />
            <Link url={SOURCE_URL} label="Code source" />
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-xl bg-blue-600 px-6 text-sm font-medium text-white shadow hover:bg-blue-700"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
