use std::fs::{self, File};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};
use tauri::Manager;
use tauri_plugin_fs::FsExt;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

#[cfg(target_os = "linux")]
mod local_http;

/// Extractions gardées pour rouvrir vite un document, et pour une autre fenêtre encore ouverte dessus.
const KEEP_OPENED: Duration = Duration::from_secs(7 * 24 * 3600);
const OPENED_DIR: &str = "opened";
const PENDING_DIR: &str = "pending";
const COMPLETE: &str = ".complete";
const ZIP32_LIMIT: u64 = 0xFFFF_FFFF;
/// Garde-fous à l'ouverture d'un document : un fichier piégé (« bombe zip ») ne doit pas remplir le disque.
const MAX_ENTRIES: usize = 20_000;
const MIN_EXTRACT_BUDGET: u64 = 1 << 30; // 1 Gio, quel que soit le fichier
const MAX_EXPANSION: u64 = 200; // au-delà : taille extraite ≤ 200 × taille du fichier

/// Seuls les chemins déjà autorisés (choisis dans une boîte de dialogue, passés en argument, cache de
/// l'application) sont acceptés par les commandes qui lisent ou écrivent sur le disque.
fn require_allowed(app: &tauri::AppHandle, path: &Path) -> Result<(), String> {
    if path.is_absolute() && app.fs_scope().is_allowed(path) {
        Ok(())
    } else {
        Err(format!("Accès refusé : {}", path.display()))
    }
}

fn has_ext(path: &str, ext: &str) -> bool {
    Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case(ext))
}

/// Nom d'un média dans le document : chemin relatif simple, jamais de « .. », de lecteur ni de racine.
fn safe_entry_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 512
        && !name.contains(['\\', ':', '\0'])
        && name.split('/').all(|part| !part.is_empty() && part != "." && part != "..")
}

/// Fichier .ubz ou .iwb passé en argument (double-clic dans l'explorateur) : on autorise sa lecture.
#[tauri::command]
fn launch_file(app: tauri::AppHandle) -> Option<String> {
    let path = std::env::args().skip(1).find(|a| {
        let a = a.to_lowercase();
        a.ends_with(".ubz") || a.ends_with(".iwb")
    })?;
    let _ = app.fs_scope().allow_file(&path);
    Some(path)
}

/// Serveur local des lecteurs YouTube et des médias (Linux seulement, voir `local_http`).
#[cfg(target_os = "linux")]
#[tauri::command]
fn local_server(app: tauri::AppHandle) -> Option<local_http::Server> {
    local_http::start(&app)
}

#[cfg(not(target_os = "linux"))]
#[tauri::command]
fn local_server() -> Option<()> {
    None
}

/// Dossier d'une session ou d'un média : ses fichiers (sans les sous-dossiers) deviennent lisibles et inscriptibles.
#[tauri::command]
fn allow_media_dir(app: tauri::AppHandle, dir: String) -> Result<(), String> {
    app.fs_scope()
        .allow_directory(&dir, false)
        .map_err(|e| e.to_string())?;
    app.asset_protocol_scope()
        .allow_directory(&dir, false)
        .map_err(|e| e.to_string())
}

fn allow_tree(app: &tauri::AppHandle, dir: &Path) -> Result<(), String> {
    app.fs_scope()
        .allow_directory(dir, true)
        .map_err(|e| e.to_string())?;
    app.asset_protocol_scope()
        .allow_directory(dir, true)
        .map_err(|e| e.to_string())
}

fn cache_subdir(app: &tauri::AppHandle, name: &str) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join(name);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Où écrire un média converti ou déposé, qui n'a pas encore de fichier.
#[tauri::command]
fn media_cache_dir(app: tauri::AppHandle) -> Result<String, String> {
    let dir = cache_subdir(&app, PENDING_DIR)?;
    allow_tree(&app, &dir)?;
    Ok(dir.to_string_lossy().into_owned())
}

#[derive(Deserialize)]
struct MediaEntry {
    name: String,
    path: String,
}

fn write_ubz(part: &Path, tmp: &Path, media: &[MediaEntry]) -> Result<(), Box<dyn std::error::Error>> {
    let mut zip = ZipWriter::new(File::create(tmp)?);
    let mut pages = ZipArchive::new(File::open(part)?)?;
    for i in 0..pages.len() {
        zip.raw_copy_file(pages.by_index_raw(i)?)?;
    }
    for m in media {
        let mut source = File::open(&m.path)?;
        let size = source.metadata()?.len();
        let options = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Stored)
            .large_file(size >= ZIP32_LIMIT);
        zip.start_file(m.name.as_str(), options)?;
        io::copy(&mut source, &mut zip)?;
    }
    zip.finish()?.sync_all()?;
    Ok(())
}

/// Ajoute les médias au zip des pages, puis remplace la cible d'un seul coup : une erreur laisse l'ancien fichier intact.
#[tauri::command(async)]
fn ubz_finish(app: tauri::AppHandle, part: String, target: String, media: Vec<MediaEntry>) -> Result<(), String> {
    // Rien n'est lu, écrit ni supprimé avant ces vérifications
    if !has_ext(&target, "ubz") || part != format!("{target}.part") {
        return Err("Enregistrement refusé : nom de fichier inattendu.".into());
    }
    require_allowed(&app, Path::new(&target))?;
    require_allowed(&app, Path::new(&part))?;
    for m in &media {
        if !safe_entry_name(&m.name) {
            return Err(format!("Enregistrement refusé : nom de média invalide « {} ».", m.name));
        }
        require_allowed(&app, Path::new(&m.path))?;
    }
    let tmp = format!("{target}.tmp");
    let result = write_ubz(Path::new(&part), Path::new(&tmp), &media)
        .map_err(|e| e.to_string())
        .and_then(|()| fs::rename(&tmp, &target).map_err(|e| e.to_string()));
    let _ = fs::remove_file(&part);
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

#[derive(Serialize)]
struct OpenedUbz {
    dir: String,
    files: Vec<String>,
}

fn extract(path: &Path, dir: &Path, min_budget: u64) -> Result<(), Box<dyn std::error::Error>> {
    let file = File::open(path)?;
    let budget = extract_budget(file.metadata()?.len(), min_budget);
    let mut archive = ZipArchive::new(file)?;
    if archive.len() > MAX_ENTRIES {
        return Err("trop de fichiers dans le document".into());
    }
    let mut written: u64 = 0;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        // Jamais hors du dossier, quels que soient les noms contenus dans le fichier
        let Some(name) = entry.enclosed_name() else {
            continue;
        };
        let out = dir.join(name);
        if entry.is_dir() {
            fs::create_dir_all(&out)?;
            continue;
        }
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent)?;
        }
        // La taille annoncée par le fichier peut mentir : on compte ce qui est réellement écrit
        let left = budget - written;
        written += io::copy(&mut (&mut entry).take(left + 1), &mut File::create(&out)?)?;
        if written > budget {
            return Err("contenu anormalement volumineux une fois décompressé".into());
        }
    }
    Ok(())
}

fn extract_budget(archive_size: u64, min_budget: u64) -> u64 {
    archive_size.saturating_mul(MAX_EXPANSION).max(min_budget)
}

fn list_files(root: &Path, dir: &Path, out: &mut Vec<String>) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let path = entry?.path();
        if path.is_dir() {
            list_files(root, &path, out)?;
        } else if path.file_name().is_some_and(|n| n != COMPLETE) {
            let rel = path.strip_prefix(root).map_err(io::Error::other)?;
            out.push(rel.to_string_lossy().replace('\\', "/"));
        }
    }
    Ok(())
}

/// Extrait un .ubz dans le cache ; le même fichier, inchangé, n'est pas extrait deux fois.
#[tauri::command(async)]
fn ubz_open(app: tauri::AppHandle, path: String) -> Result<OpenedUbz, String> {
    require_allowed(&app, Path::new(&path))?;
    let meta = fs::metadata(&path).map_err(|e| e.to_string())?;
    let mut hash = DefaultHasher::new();
    path.hash(&mut hash);
    meta.len().hash(&mut hash);
    meta.modified().map_err(|e| e.to_string())?.hash(&mut hash);
    let dir = cache_subdir(&app, OPENED_DIR)?.join(format!("{:016x}", hash.finish()));
    let complete = dir.join(COMPLETE);
    if !complete.exists() {
        // Une extraction interrompue ne doit pas passer pour complète
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        extract(Path::new(&path), &dir, MIN_EXTRACT_BUDGET).map_err(|e| {
            let _ = fs::remove_dir_all(&dir);
            format!("Ce fichier n'est pas un document valide : {e}")
        })?;
    }
    fs::write(&complete, b"").map_err(|e| e.to_string())?; // sa date marque le dernier usage
    allow_tree(&app, &dir)?;
    let mut files = Vec::new();
    list_files(&dir, &dir, &mut files).map_err(|e| e.to_string())?;
    Ok(OpenedUbz {
        dir: dir.to_string_lossy().into_owned(),
        files,
    })
}

/// Retire ce qui n'a pas servi depuis longtemps ; un fichier encore utilisé par une autre fenêtre est protégé par sa date.
fn clean_cache(app: &tauri::AppHandle) {
    for name in [OPENED_DIR, PENDING_DIR] {
        let Ok(root) = cache_subdir(app, name) else {
            continue;
        };
        let Ok(entries) = fs::read_dir(&root) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let marker = if path.is_dir() { path.join(COMPLETE) } else { path.clone() };
            let age = fs::metadata(&marker)
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| SystemTime::now().duration_since(t).ok());
            // Sans date lisible : extraction interrompue, à retirer
            if age.is_none_or(|a| a > KEEP_OPENED) {
                let _ = if path.is_dir() { fs::remove_dir_all(&path) } else { fs::remove_file(&path) };
            }
        }
    }
}

/// Familles de polices installées sur l'ordinateur, triées et sans doublon.
#[tauri::command]
async fn system_fonts() -> Vec<String> {
    list_system_fonts()
}

fn list_system_fonts() -> Vec<String> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();
    let mut names: Vec<String> = db
        .faces()
        .filter_map(|f| f.families.first().map(|(name, _)| name.clone()))
        .filter(|n| !n.starts_with('.'))
        .collect();
    names.sort_by_key(|n| n.to_lowercase());
    names.dedup();
    names
}

// --- Mode caché : fenêtre transparente, les clics traversent sauf sur les boîtes d'outils

/// Zones (x, y, largeur, hauteur, en pixels CSS de la fenêtre) qui gardent les clics.
#[derive(Default)]
struct Passthrough {
    enabled: bool,
    rects: Vec<[f64; 4]>,
}

type PassthroughState = Arc<Mutex<Passthrough>>;

/// Active ou non les clics traversants ; hors des zones données, la fenêtre laisse passer la souris.
#[tauri::command]
fn set_passthrough(
    window: tauri::WebviewWindow,
    state: tauri::State<PassthroughState>,
    enabled: bool,
    rects: Vec<[f64; 4]>,
) {
    #[cfg(target_os = "linux")]
    set_input_shape(&window, enabled.then(|| rects.clone()));
    #[cfg(not(target_os = "linux"))]
    let _ = window;
    if let Ok(mut p) = state.lock() {
        p.enabled = enabled;
        p.rects = rects;
    }
}

/// Linux : GTK sait limiter les clics d'une fenêtre à une région (forme d'entrée), sous X11 comme
/// sous Wayland. On lui donne les boîtes d'outils ; ailleurs, les clics vont à l'application du dessous.
/// (Suivre le pointeur ne marche pas sous Wayland : sa position y est toujours (0, 0).)
#[cfg(target_os = "linux")]
fn set_input_shape(window: &tauri::WebviewWindow, rects: Option<Vec<[f64; 4]>>) {
    let w = window.clone();
    let _ = window.run_on_main_thread(move || {
        use gtk::prelude::WidgetExt;
        let Ok(gw) = w.gtk_window() else { return };
        match rects {
            Some(rects) => {
                let region = gtk::cairo::Region::create();
                for r in rects {
                    let x = r[0].floor() as i32;
                    let y = r[1].floor() as i32;
                    let rect = gtk::cairo::RectangleInt::new(
                        x,
                        y,
                        (r[0] + r[2]).ceil() as i32 - x,
                        (r[1] + r[3]).ceil() as i32 - y,
                    );
                    let _ = region.union_rectangle(&rect);
                }
                gw.input_shape_combine_region(Some(&region));
            }
            None => gw.input_shape_combine_region(None),
        }
    });
}

/// Fenêtre du mode caché : au premier plan. Linux : GNOME (Wayland) peint un fond noir derrière une
/// fenêtre en plein écran, même transparente ; on passe donc en fenêtre agrandie sans barre de titre.
#[tauri::command]
fn set_hidden_window(window: tauri::WebviewWindow, hidden: bool) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        if hidden {
            window.set_decorations(false).map_err(|e| e.to_string())?;
            window.set_fullscreen(false).map_err(|e| e.to_string())?;
            window.unmaximize().map_err(|e| e.to_string())?;
            window.maximize().map_err(|e| e.to_string())?;
        } else {
            window.set_decorations(true).map_err(|e| e.to_string())?;
            window.set_fullscreen(true).map_err(|e| e.to_string())?;
        }
    }
    window.set_always_on_top(hidden).map_err(|e| e.to_string())
}

/// Windows : une fenêtre ne peut pas laisser passer les clics sur une partie seulement d'elle-même ;
/// on suit le pointeur et on bascule selon qu'il est sur une boîte d'outils ou non.
#[cfg(not(target_os = "linux"))]
fn passthrough_loop(app: tauri::AppHandle, state: PassthroughState) {
    let mut ignoring = false;
    loop {
        std::thread::sleep(Duration::from_millis(15));
        let Some(win) = app.get_webview_window("main") else { continue };
        let want = match state.lock() {
            Ok(p) if p.enabled => match (win.cursor_position(), win.inner_position(), win.scale_factor()) {
                (Ok(c), Ok(i), Ok(s)) => {
                    let x = (c.x - i.x as f64) / s;
                    let y = (c.y - i.y as f64) / s;
                    !p.rects.iter().any(|r| x >= r[0] && y >= r[1] && x <= r[0] + r[2] && y <= r[1] + r[3])
                }
                _ => false, // position du pointeur inconnue : la fenêtre garde les clics
            },
            _ => false,
        };
        if want != ignoring && win.set_ignore_cursor_events(want).is_ok() {
            ignoring = want;
        }
    }
}

/// Capture de l'écran où se trouve la fenêtre. Réponse binaire : largeur, hauteur, puis position
/// du coin de la fenêtre dans l'image (4 entiers i32), suivis des pixels RGBA.
#[tauri::command]
async fn capture_screen(window: tauri::WebviewWindow) -> Result<tauri::ipc::Response, String> {
    let pos = window.inner_position().map_err(|e| e.to_string())?;
    let size = window.inner_size().map_err(|e| e.to_string())?;
    let (img, ox, oy) = grab_screen(pos.x + size.width as i32 / 2, pos.y + size.height as i32 / 2).await?;
    let mut out = Vec::with_capacity(16 + img.as_raw().len());
    for v in [img.width() as i32, img.height() as i32, pos.x - ox, pos.y - oy] {
        out.extend_from_slice(&v.to_le_bytes());
    }
    out.extend_from_slice(img.as_raw());
    Ok(tauri::ipc::Response::new(out))
}

#[cfg(windows)]
async fn grab_screen(cx: i32, cy: i32) -> Result<(image::RgbaImage, i32, i32), String> {
    let m = xcap::Monitor::from_point(cx, cy).map_err(|e| e.to_string())?;
    let img = m.capture_image().map_err(|e| e.to_string())?;
    Ok((img, m.x().unwrap_or(0), m.y().unwrap_or(0)))
}

/// Linux (X11 comme Wayland) : portail de capture du bureau ; le système peut demander l'autorisation.
#[cfg(target_os = "linux")]
async fn grab_screen(_cx: i32, _cy: i32) -> Result<(image::RgbaImage, i32, i32), String> {
    use ashpd::desktop::screenshot::Screenshot;
    let response = Screenshot::request()
        .interactive(false)
        .modal(false)
        .send()
        .await
        .and_then(|r| r.response())
        .map_err(|e| format!("Capture refusée ou impossible : {e}"))?;
    let path = url::Url::parse(response.uri().as_str())
        .ok()
        .and_then(|u| u.to_file_path().ok())
        .ok_or_else(|| "Capture introuvable.".to_string())?;
    let img = image::open(&path).map_err(|e| e.to_string())?.to_rgba8();
    let _ = fs::remove_file(&path);
    Ok((img, 0, 0))
}

#[cfg(not(any(windows, target_os = "linux")))]
async fn grab_screen(_cx: i32, _cy: i32) -> Result<(image::RgbaImage, i32, i32), String> {
    Err("Capture non disponible sur ce système.".into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let handle = app.handle().clone();
            std::thread::spawn(move || clean_cache(&handle));
            let state = PassthroughState::default();
            app.manage(state.clone());
            #[cfg(not(target_os = "linux"))]
            {
                let handle = app.handle().clone();
                std::thread::spawn(move || passthrough_loop(handle, state));
            }
            #[cfg(target_os = "linux")]
            drop(state); // Linux : forme d'entrée GTK, voir `set_input_shape`
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            launch_file,
            allow_media_dir,
            media_cache_dir,
            ubz_finish,
            ubz_open,
            system_fonts,
            set_passthrough,
            set_hidden_window,
            capture_screen,
            local_server
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    #[test]
    fn noms_de_medias() {
        assert!(super::safe_entry_name("videos/film.mp4"));
        assert!(super::safe_entry_name("audios/{a-b} c.mp3"));
        for bad in ["", "../x.mp4", "videos/../../x", "/etc/passwd", "C:\\x.mp4", "videos\\x.mp4", "a//b", "./a"] {
            assert!(!super::safe_entry_name(bad), "{bad}");
        }
    }

    #[test]
    fn extensions_et_budget() {
        assert!(super::has_ext("C:\\cours\\Leçon.UBZ", "ubz"));
        assert!(!super::has_ext("C:\\cours\\ubz", "ubz"));
        assert!(!super::has_ext("notes.ubz.exe", "ubz"));
        assert_eq!(super::extract_budget(10, 1 << 30), 1 << 30);
        assert_eq!(super::extract_budget(1 << 30, 1 << 30), 200 << 30);
        assert_eq!(super::extract_budget(u64::MAX, 1 << 30), u64::MAX);
    }

    #[test]
    fn bombe_zip_refusee() {
        use std::io::Write;
        let dir = std::env::temp_dir().join(format!("tl-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("out")).unwrap();
        let zip_path = dir.join("bombe.ubz");
        let mut zip = zip::ZipWriter::new(std::fs::File::create(&zip_path).unwrap());
        let options = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        zip.start_file("page000.svg", options).unwrap();
        let block = vec![0u8; 1 << 20];
        for _ in 0..64 {
            zip.write_all(&block).unwrap(); // 64 Mio de zéros : quelques dizaines de Kio une fois compressés
        }
        zip.finish().unwrap();
        // Bien plus de 200 fois la taille du fichier : refusé ; avec un budget suffisant, accepté
        assert!(super::extract(&zip_path, &dir.join("out"), 1 << 20).is_err());
        assert!(super::extract(&zip_path, &dir.join("out"), 1 << 30).is_ok());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn lists_installed_fonts() {
        let fonts = super::list_system_fonts();
        println!("{} polices, ex. {:?}", fonts.len(), &fonts[..fonts.len().min(8)]);
        assert!(!fonts.is_empty());
    }
}
