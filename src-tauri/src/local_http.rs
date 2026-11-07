//! Linux seulement : petit serveur HTTP local, sur 127.0.0.1 et un port aléatoire.
//!
//! Sous Linux, la page de l'application est servie en `tauri://localhost`, et WebKitGTK pose deux problèmes
//! que Windows n'a pas (page en `http://tauri.localhost`, WebView2) :
//! - aucun en-tête Referer n'est envoyé au lecteur YouTube intégré, qui affiche « erreur 153 ».
//!   `/youtube/<id>` sert une page contenant le lecteur : elle fournit ce Referer ;
//! - les lecteurs `<video>` et `<audio>` ne savent pas lire les adresses `asset://`.
//!   `/media/<jeton>/<chemin>` sert les fichiers médias, avec les requêtes partielles (Range) qu'il faut
//!   pour se déplacer dans une vidéo. Seuls les chemins autorisés au protocole asset sont servis, et le
//!   jeton secret empêche une page web ou un autre programme de lire les fichiers par ce serveur.

use std::fs::File;
use std::io::{self, BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Component, PathBuf};
use std::sync::OnceLock;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager};

#[derive(Clone, Serialize)]
pub struct Server {
    port: u16,
    token: String,
}

static SERVER: OnceLock<Option<Server>> = OnceLock::new();

/// Adresse du serveur, démarré au premier appel ; None s'il n'a pas pu démarrer.
pub fn start(app: &AppHandle) -> Option<Server> {
    SERVER
        .get_or_init(|| {
            let token = random_token()?;
            let listener = TcpListener::bind("127.0.0.1:0").ok()?;
            let port = listener.local_addr().ok()?.port();
            let (app, secret) = (app.clone(), token.clone());
            std::thread::spawn(move || {
                for stream in listener.incoming().flatten() {
                    let (app, secret) = (app.clone(), secret.clone());
                    std::thread::spawn(move || {
                        let _ = serve(stream, &app, &secret);
                    });
                }
            });
            Some(Server { port, token })
        })
        .clone()
}

fn random_token() -> Option<String> {
    let mut bytes = [0u8; 16];
    File::open("/dev/urandom").ok()?.read_exact(&mut bytes).ok()?;
    Some(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

fn valid_id(id: &str) -> bool {
    (6..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// `/youtube/<id>` ou `/youtube/<id>?start=<secondes>` → adresse du lecteur.
fn embed_url(target: &str) -> Option<String> {
    let rest = target.strip_prefix("/youtube/")?;
    let (id, query) = rest.split_once('?').unwrap_or((rest, ""));
    if !valid_id(id) {
        return None;
    }
    let start = query
        .split('&')
        .find_map(|kv| kv.strip_prefix("start="))
        .and_then(|s| s.parse::<u32>().ok())
        .filter(|&s| s > 0);
    Some(match start {
        Some(s) => format!("https://www.youtube-nocookie.com/embed/{id}?rel=0&start={s}"),
        None => format!("https://www.youtube-nocookie.com/embed/{id}?rel=0"),
    })
}

fn youtube_page(src: &str) -> String {
    format!(
        "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Vidéo en ligne</title>\
         <style>html,body{{margin:0;height:100%;background:#000;overflow:hidden}}iframe{{display:block;border:0;width:100%;height:100%}}</style>\
         </head><body><iframe src=\"{src}\" title=\"Vidéo en ligne\" \
         allow=\"autoplay; encrypted-media; picture-in-picture; fullscreen\" allowfullscreen \
         referrerpolicy=\"strict-origin-when-cross-origin\"></iframe></body></html>"
    )
}

fn percent_decode(s: &str) -> Option<String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let hex = std::str::from_utf8(b.get(i + 1..i + 3)?).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// `/media/<jeton>/<chemin encodé>` → chemin absolu, sans `..`.
fn media_path(target: &str, token: &str) -> Option<PathBuf> {
    let rest = target.strip_prefix("/media/")?.strip_prefix(token)?.strip_prefix('/')?;
    let rest = rest.split('?').next()?;
    let path = PathBuf::from(percent_decode(rest)?);
    let clean = path.is_absolute() && path.components().all(|c| !matches!(c, Component::ParentDir));
    clean.then_some(path)
}

fn mime_of(path: &std::path::Path) -> &'static str {
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    match ext.as_str() {
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "ogv" => "video/ogg",
        "mov" => "video/quicktime",
        "mp3" => "audio/mpeg",
        "m4a" | "aac" => "audio/mp4",
        "wav" => "audio/wav",
        "flac" => "audio/flac",
        "ogg" | "oga" | "opus" => "audio/ogg",
        _ => "application/octet-stream",
    }
}

/// `bytes=a-b`, `bytes=a-` ou `bytes=-n` → (début, fin incluse) ; None si hors du fichier.
fn parse_range(value: &str, len: u64) -> Option<(u64, u64)> {
    let spec = value.trim().strip_prefix("bytes=")?.split(',').next()?.trim();
    let (a, b) = spec.split_once('-')?;
    let (start, end) = if a.is_empty() {
        let n: u64 = b.parse().ok()?;
        (len.saturating_sub(n), len.checked_sub(1)?)
    } else {
        let start: u64 = a.parse().ok()?;
        let end = if b.is_empty() { len.saturating_sub(1) } else { b.parse::<u64>().ok()?.min(len.saturating_sub(1)) };
        (start, end)
    };
    (start <= end && end < len).then_some((start, end))
}

fn head(stream: &mut TcpStream, status: &str, headers: &[(&str, String)]) -> io::Result<()> {
    let mut h = format!("HTTP/1.1 {status}\r\nConnection: close\r\nCache-Control: no-store\r\n");
    for (k, v) in headers {
        h.push_str(&format!("{k}: {v}\r\n"));
    }
    h.push_str("\r\n");
    stream.write_all(h.as_bytes())
}

fn serve(stream: TcpStream, app: &AppHandle, token: &str) -> io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    let mut reader = BufReader::new(stream.try_clone()?.take(64 * 1024));
    let mut request = String::new();
    reader.read_line(&mut request)?;
    let mut range = None;
    let mut line = String::new();
    while reader.read_line(&mut line)? > 2 {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("range") {
                range = Some(v.trim().to_string());
            }
        }
        line.clear();
    }

    let mut stream = stream;
    let mut parts = request.split_whitespace();
    let (method, target) = (parts.next().unwrap_or(""), parts.next().unwrap_or(""));
    let with_body = method == "GET";
    if !with_body && method != "HEAD" {
        return head(&mut stream, "405 Method Not Allowed", &[("Content-Length", "0".into())]);
    }

    if let Some(src) = embed_url(target) {
        let body = youtube_page(&src);
        head(&mut stream, "200 OK", &[
            ("Content-Type", "text/html; charset=utf-8".into()),
            ("Content-Length", body.len().to_string()),
            ("Content-Security-Policy", "default-src 'none'; frame-src https://www.youtube-nocookie.com; style-src 'unsafe-inline'".into()),
            ("Referrer-Policy", "strict-origin-when-cross-origin".into()),
        ])?;
        if with_body {
            stream.write_all(body.as_bytes())?;
        }
        return stream.flush();
    }

    let path = media_path(target, token).filter(|p| app.asset_protocol_scope().is_allowed(p));
    let Some((path, mut file)) = path.and_then(|p| File::open(&p).ok().map(|f| (p, f))) else {
        return head(&mut stream, "404 Not Found", &[("Content-Length", "0".into())]);
    };
    let len = file.metadata()?.len();
    // Pas de secret à protéger dans la réponse : le jeton de l'adresse suffit. `*` permet de prendre
    // l'aperçu d'une vidéo (lecteur en `crossOrigin = "anonymous"`).
    let mut headers = vec![
        ("Content-Type", mime_of(&path).to_string()),
        ("Accept-Ranges", "bytes".to_string()),
        ("Access-Control-Allow-Origin", "*".to_string()),
    ];
    let (status, start, count) = match range {
        None => ("200 OK", 0, len),
        Some(r) => match parse_range(&r, len) {
            Some((a, b)) => {
                headers.push(("Content-Range", format!("bytes {a}-{b}/{len}")));
                ("206 Partial Content", a, b - a + 1)
            }
            None => {
                headers.push(("Content-Range", format!("bytes */{len}")));
                headers.push(("Content-Length", "0".into()));
                return head(&mut stream, "416 Range Not Satisfiable", &headers);
            }
        },
    };
    headers.push(("Content-Length", count.to_string()));
    head(&mut stream, status, &headers)?;
    if with_body {
        file.seek(SeekFrom::Start(start))?;
        io::copy(&mut file.take(count), &mut stream)?;
    }
    stream.flush()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adresses_youtube() {
        assert_eq!(
            embed_url("/youtube/dQw4w9WgXcQ").as_deref(),
            Some("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0")
        );
        assert_eq!(
            embed_url("/youtube/dQw4w9WgXcQ?start=42").as_deref(),
            Some("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&start=42")
        );
        assert_eq!(embed_url("/youtube/abc\"><script>"), None);
        assert_eq!(embed_url("/autre"), None);
    }

    #[test]
    fn chemins_des_medias() {
        assert_eq!(
            media_path("/media/abc/%2Fhome%2Fy%2F%7Bx%7D%20b.mp4", "abc"),
            Some(PathBuf::from("/home/y/{x} b.mp4"))
        );
        assert_eq!(media_path("/media/faux/%2Fhome%2Fa.mp4", "abc"), None);
        assert_eq!(media_path("/media/abc/%2Fhome%2F..%2Fetc%2Fpasswd", "abc"), None);
        assert_eq!(media_path("/media/abc/relatif.mp4", "abc"), None);
        assert_eq!(media_path("/media/abc/%ZZ", "abc"), None);
    }

    #[test]
    fn plages() {
        assert_eq!(parse_range("bytes=0-", 100), Some((0, 99)));
        assert_eq!(parse_range("bytes=10-19", 100), Some((10, 19)));
        assert_eq!(parse_range("bytes=90-200", 100), Some((90, 99)));
        assert_eq!(parse_range("bytes=-10", 100), Some((90, 99)));
        assert_eq!(parse_range("bytes=100-", 100), None);
        assert_eq!(parse_range("bytes=0-", 0), None);
    }
}
