import { BaseDirectory, exists, mkdir, readTextFile, remove, rename, writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { IS_TAURI, blobChunks, readFileBlob } from "./files";

const DIR = "recovery";
const MEDIA_DIR = `${DIR}/media`;
const SESSION = `${DIR}/autosave.iwb`;
const META = `${DIR}/autosave.meta.json`;
const base = { baseDir: BaseDirectory.AppData };

export interface RecoveryMeta {
  name: string;
  path: string | null; // fichier d'origine, s'il y en avait un
  at: string; // date de la dernière sauvegarde automatique (ISO)
  mediaPaths?: Record<string, string>; // médias déjà sur le disque : id → chemin
}

/** Écriture atomique : fichier temporaire puis renommage. */
async function atomicWrite(path: string, content: string) {
  const tmp = `${path}.tmp`;
  await writeTextFile(tmp, content, base);
  await rename(tmp, path, { oldPathBaseDir: BaseDirectory.AppData, newPathBaseDir: BaseDirectory.AppData });
}

/** Une vidéo ne change jamais : elle n'est écrite qu'une fois, et non à chaque sauvegarde automatique. */
async function writeMedia(media: { id: string; blob: Blob }[]) {
  for (const { id, blob } of media) {
    const path = `${MEDIA_DIR}/${id}`;
    if (await exists(path, base)) continue;
    await writeFile(`${path}.tmp`, blobChunks(blob), base);
    await rename(`${path}.tmp`, path, { oldPathBaseDir: BaseDirectory.AppData, newPathBaseDir: BaseDirectory.AppData });
    await writeTextFile(`${path}.type`, blob.type, base);
  }
}

// --- Version web : la sauvegarde de secours est rangée dans le navigateur (IndexedDB), sur cet ordinateur

const DB_NAME = "tableau-libre";
const STORE = "recuperation";
const mediaKey = (id: string) => `media:${id}`;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Une transaction : tout est écrit, ou rien. */
async function inStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => T): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const result = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

const asked = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

async function writeWebRecovery(session: string, meta: RecoveryMeta, media: { id: string; blob: Blob }[]) {
  const known = new Set(await inStore("readonly", (s) => asked(s.getAllKeys())).then((r) => r));
  for (const { id, blob } of media) {
    if (known.has(mediaKey(id))) continue;
    try {
      await inStore("readwrite", (s) => void s.put(blob, mediaKey(id)));
    } catch (e) {
      // Place refusée par le navigateur (gros fichier) : le reste de la session est sauvegardé quand même
      console.warn("Média non sauvegardé :", id, e);
    }
  }
  await inStore("readwrite", (s) => {
    s.put(session, "session");
    s.put(meta, "meta");
  });
}

async function readWebRecovery(): Promise<{ meta: RecoveryMeta; text: string } | null> {
  const [meta, text] = await Promise.all(await inStore("readonly", (s) => [asked(s.get("meta")), asked(s.get("session"))]));
  return meta && typeof text === "string" ? { meta: meta as RecoveryMeta, text } : null;
}

export async function writeRecovery(session: string, meta: RecoveryMeta, media: { id: string; blob: Blob }[] = []) {
  if (!IS_TAURI) return writeWebRecovery(session, meta, media);
  await mkdir(MEDIA_DIR, { ...base, recursive: true });
  await writeMedia(media);
  await atomicWrite(SESSION, session);
  await atomicWrite(META, JSON.stringify(meta)); // les métadonnées en dernier : leur présence valide la sauvegarde
}

export async function readRecovery(): Promise<{ meta: RecoveryMeta; text: string } | null> {
  try {
    if (!IS_TAURI) return await readWebRecovery();
    if (!(await exists(META, base)) || !(await exists(SESSION, base))) return null;
    const meta = JSON.parse(await readTextFile(META, base)) as RecoveryMeta;
    const text = await readTextFile(SESSION, base);
    return { meta, text };
  } catch {
    return null;
  }
}

/** Vidéos retrouvées ; une vidéo absente s'affichera comme introuvable, sans bloquer la restauration. */
export async function readRecoveryMedia(ids: string[]): Promise<Map<string, Blob>> {
  const media = new Map<string, Blob>();
  for (const id of ids) {
    try {
      if (!IS_TAURI) {
        const blob = await inStore("readonly", (s) => asked(s.get(mediaKey(id)))).then((r) => r);
        if (blob instanceof Blob) media.set(id, blob);
        continue;
      }
      const path = `${MEDIA_DIR}/${id}`;
      const type = await readTextFile(`${path}.type`, base);
      media.set(id, await readFileBlob(path, base, type));
    } catch (e) {
      console.warn("Vidéo non récupérée :", id, e);
    }
  }
  return media;
}

export async function clearRecovery() {
  if (!IS_TAURI) {
    // Navigation privée, stockage refusé : rien n'a pu être sauvegardé, rien à effacer
    await inStore("readwrite", (s) => void s.clear()).catch(() => {});
    return;
  }
  for (const p of [META, SESSION, `${SESSION}.tmp`, `${META}.tmp`, MEDIA_DIR]) {
    try {
      if (await exists(p, base)) await remove(p, { ...base, recursive: p === MEDIA_DIR });
    } catch {
      /* rien à faire : au pire, une proposition de restauration en trop */
    }
  }
}
