//! Linux seulement : relais local pour les lecteurs YouTube intégrés.
//!
//! Sous Linux, la page de l'application est servie en `tauri://localhost` ; WebKitGTK n'envoie alors
//! aucun en-tête Referer au lecteur intégré, que YouTube refuse (« erreur 153 »). Le lecteur est donc
//! placé dans une petite page servie en `http://127.0.0.1:<port>`, qui fournit ce Referer.
//! Sous Windows, la page est en `http://tauri.localhost` et le lecteur fonctionne directement.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::OnceLock;
use std::time::Duration;

static PORT: OnceLock<Option<u16>> = OnceLock::new();

/// Port du relais, démarré au premier appel ; None s'il n'a pas pu démarrer.
pub fn port() -> Option<u16> {
    *PORT.get_or_init(|| {
        let listener = TcpListener::bind("127.0.0.1:0").ok()?;
        let port = listener.local_addr().ok()?.port();
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                std::thread::spawn(move || {
                    let _ = serve(stream);
                });
            }
        });
        Some(port)
    })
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

fn page(src: &str) -> String {
    format!(
        "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Vidéo en ligne</title>\
         <style>html,body{{margin:0;height:100%;background:#000;overflow:hidden}}iframe{{display:block;border:0;width:100%;height:100%}}</style>\
         </head><body><iframe src=\"{src}\" title=\"Vidéo en ligne\" \
         allow=\"autoplay; encrypted-media; picture-in-picture; fullscreen\" allowfullscreen \
         referrerpolicy=\"strict-origin-when-cross-origin\"></iframe></body></html>"
    )
}

fn serve(stream: TcpStream) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    let mut reader = BufReader::new(stream.try_clone()?.take(16 * 1024));
    let mut request = String::new();
    reader.read_line(&mut request)?;
    // Lecture des en-têtes, ignorés
    let mut line = String::new();
    while reader.read_line(&mut line)? > 2 {
        line.clear();
    }

    let mut parts = request.split_whitespace();
    let (method, target) = (parts.next().unwrap_or(""), parts.next().unwrap_or(""));
    let found = if method == "GET" { embed_url(target) } else { None };
    let (status, body) = match found {
        Some(src) => ("200 OK", page(&src)),
        None => ("404 Not Found", String::new()),
    };
    let mut stream = stream;
    write!(
        stream,
        "HTTP/1.1 {status}\r\n\
         Content-Type: text/html; charset=utf-8\r\n\
         Content-Length: {}\r\n\
         Content-Security-Policy: default-src 'none'; frame-src https://www.youtube-nocookie.com; style-src 'unsafe-inline'\r\n\
         Referrer-Policy: strict-origin-when-cross-origin\r\n\
         Cache-Control: no-store\r\n\
         Connection: close\r\n\r\n{body}",
        body.len()
    )?;
    stream.flush()
}

#[cfg(test)]
mod tests {
    use super::embed_url;

    #[test]
    fn adresses() {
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
}
