use serde::Serialize;
use sha2::{Digest, Sha256};
use std::net::IpAddr;
use url::Url;

const APP_ID: &str = "com.auracine.app";

const DIRECT_MEDIA_EXTENSIONS: &[&str] = &[
    ".mp4", ".m4v", ".webm", ".mov", ".ogv", ".mp3", ".m4a", ".ogg", ".wav", ".flac",
];

const BLOCKED_MEDIA_EXTENSIONS: &[&str] = &[".m3u8", ".mpd", ".ts", ".m4s"];

const BLOCKED_EMBED_HOSTS: &[&str] = &[
    "youtube.com",
    "youtu.be",
    "vimeo.com",
    "dailymotion.com",
    "twitch.tv",
    "ok.ru",
    "doodstream",
    "streamtape",
    "filemoon",
    "voe.sx",
    "mixdrop",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeSystemInfo {
    pub os: String,
    pub arch: String,
    pub app_id: String,
    pub runtime: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeMediaCheckResult {
    pub allowed: bool,
    pub reason: String,
    pub host: Option<String>,
}

fn is_private_or_reserved_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            v4.is_private()
                || v4.is_loopback()
                || v4.is_link_local()
                || v4.is_broadcast()
                || v4.is_unspecified()
                || v4.is_multicast()
                || (v4.octets()[0] == 100 && (v4.octets()[1] & 0b1100_0000) == 64)
        }
        IpAddr::V6(v6) => {
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (v6.segments()[0] & 0xfe00) == 0xfc00
                || (v6.segments()[0] & 0xffc0) == 0xfe80
        }
    }
}

pub fn check_media_url(raw: &str) -> NativeMediaCheckResult {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return NativeMediaCheckResult {
            allowed: false,
            reason: "URL vacía.".to_string(),
            host: None,
        };
    }

    let parsed = match Url::parse(trimmed) {
        Ok(u) => u,
        Err(_) => {
            return NativeMediaCheckResult {
                allowed: false,
                reason: "Formato de URL no válido.".to_string(),
                host: None,
            }
        }
    };

    let scheme = parsed.scheme();
    if scheme != "https" && scheme != "http" {
        return NativeMediaCheckResult {
            allowed: false,
            reason: "Solo se permiten enlaces HTTP o HTTPS.".to_string(),
            host: None,
        };
    }

    let host = match parsed.host_str() {
        Some(h) if !h.is_empty() => h.to_lowercase(),
        _ => {
            return NativeMediaCheckResult {
                allowed: false,
                reason: "La URL no contiene un dominio válido.".to_string(),
                host: None,
            }
        }
    };

    if host == "localhost"
        || host.ends_with(".localhost")
        || host.ends_with(".local")
        || host.ends_with(".internal")
    {
        return NativeMediaCheckResult {
            allowed: false,
            reason: "Destino local o privado bloqueado por seguridad.".to_string(),
            host: Some(host),
        };
    }

    if let Ok(ip) = host.parse::<IpAddr>() {
        if is_private_or_reserved_ip(ip) {
            return NativeMediaCheckResult {
                allowed: false,
                reason: "Dirección IP privada o reservada bloqueada.".to_string(),
                host: Some(host),
            };
        }
    }

    NativeMediaCheckResult {
        allowed: true,
        reason: "URL segura.".to_string(),
        host: Some(host),
    }
}

pub fn check_offline_source(raw: &str) -> NativeMediaCheckResult {
    let base = check_media_url(raw);
    if !base.allowed {
        return base;
    }

    let host = base.host.clone().unwrap_or_default();
    if BLOCKED_EMBED_HOSTS.iter().any(|b| host.contains(b)) {
        return NativeMediaCheckResult {
            allowed: false,
            reason: "Este servidor usa streaming integrado o protegido y no admite descarga directa.".to_string(),
            host: base.host,
        };
    }

    let path = Url::parse(raw.trim())
        .map(|u| u.path().to_lowercase())
        .unwrap_or_default();

    if BLOCKED_MEDIA_EXTENSIONS.iter().any(|ext| path.ends_with(ext)) {
        return NativeMediaCheckResult {
            allowed: false,
            reason: "Los manifiestos adaptativos (HLS/DASH) no están permitidos para descarga directa.".to_string(),
            host: base.host,
        };
    }

    if DIRECT_MEDIA_EXTENSIONS.iter().any(|ext| path.ends_with(ext)) {
        return NativeMediaCheckResult {
            allowed: true,
            reason: "Fuente directa compatible con descarga local.".to_string(),
            host: base.host,
        };
    }

    NativeMediaCheckResult {
        allowed: false,
        reason: "Solo se admiten archivos multimedia directos autorizados (.mp4, .webm, .mp3, etc.).".to_string(),
        host: base.host,
    }
}

pub fn sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    let result = hasher.finalize();
    result.iter().map(|b| format!("{:02x}", b)).collect()
}

pub fn clean_plain_text(input: &str, max_len: usize) -> String {
    let cap = max_len.clamp(1, 10_000);
    input
        .chars()
        .filter(|c| !c.is_control() || *c == '\n')
        .take(cap)
        .collect::<String>()
        .trim()
        .to_string()
}

pub fn is_safe_external_https_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 {
        return None;
    }
    if trimmed.chars().any(|c| c.is_control()) {
        return None;
    }
    let parsed = Url::parse(trimmed).ok()?;
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return None;
    }
    match parsed.scheme() {
        "https" => Some(parsed.to_string()),
        "http" => {
            let host = parsed.host_str()?.to_lowercase();
            if host == "localhost" || host == "127.0.0.1" {
                Some(parsed.to_string())
            } else {
                None
            }
        }
        _ => None,
    }
}

#[tauri::command]
fn get_native_system_info() -> NativeSystemInfo {
    NativeSystemInfo {
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        app_id: APP_ID.to_string(),
        runtime: "tauri-rust".to_string(),
    }
}

#[tauri::command]
fn validate_media_url(url: String) -> NativeMediaCheckResult {
    check_media_url(&url)
}

#[tauri::command]
fn evaluate_offline_source(url: String) -> NativeMediaCheckResult {
    check_offline_source(&url)
}

#[tauri::command]
fn compute_sha256_hex(input: String) -> String {
    sha256_hex(&input)
}

#[tauri::command]
fn sanitize_plain_text(input: String, max_len: usize) -> String {
    clean_plain_text(&input, max_len)
}

#[tauri::command]
fn open_external_url(url: String) -> Result<bool, String> {
    let safe_url = is_safe_external_https_url(&url)
        .ok_or_else(|| "Solo se permiten enlaces HTTPS seguros.".to_string())?;

    #[cfg(target_os = "windows")]
    let status = std::process::Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", &safe_url])
        .spawn()
        .map(|_| true)
        .map_err(|e| format!("No se pudo abrir el navegador: {}", e))?;

    #[cfg(target_os = "macos")]
    let status = std::process::Command::new("open")
        .arg(&safe_url)
        .spawn()
        .map(|_| true)
        .map_err(|e| format!("No se pudo abrir el navegador: {}", e))?;

    #[cfg(all(unix, not(target_os = "macos")))]
    let status = std::process::Command::new("xdg-open")
        .arg(&safe_url)
        .spawn()
        .map(|_| true)
        .map_err(|e| format!("No se pudo abrir el navegador: {}", e))?;

    Ok(status)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(not(test))]
    {
        tauri::Builder::default()
            .invoke_handler(tauri::generate_handler![
                get_native_system_info,
                validate_media_url,
                evaluate_offline_source,
                compute_sha256_hex,
                sanitize_plain_text,
                open_external_url
            ])
            .run(tauri::generate_context!())
            .expect("No se pudo iniciar la aplicación nativa StreamFlow");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_safe_and_unsafe_urls() {
        assert!(check_media_url("https://cdn.example.org/movie.mp4").allowed);
        assert!(!check_media_url("javascript:alert(1)").allowed);
        assert!(!check_media_url("http://127.0.0.1:8080/secret").allowed);
        assert!(!check_media_url("http://192.168.1.10/stream.mp4").allowed);
        assert!(!check_media_url("http://localhost:3000/api").allowed);
    }

    #[test]
    fn checks_offline_download_policy() {
        assert!(check_offline_source("https://cdn.example.org/videos/demo.mp4").allowed);
        assert!(check_offline_source("https://cdn.example.org/audio/song.mp3").allowed);
        assert!(!check_offline_source("https://www.youtube.com/watch?v=abc").allowed);
        assert!(!check_offline_source("https://cdn.example.org/live/master.m3u8").allowed);
        assert!(!check_offline_source("https://cdn.example.org/page.html").allowed);
    }

    #[test]
    fn computes_known_sha256_digest() {
        let digest = sha256_hex("streamflow");
        assert_eq!(digest.len(), 64);
        assert_eq!(
            digest,
            "1db99a646697ed4e9ebca197270be4caf51426db3dc328b13a2c17dc1da2007b"
        );
    }

    #[test]
    fn sanitizes_control_characters_and_truncates() {
        assert_eq!(clean_plain_text("Hola\u{0000}\u{0007}Mundo", 20), "HolaMundo");
        assert_eq!(clean_plain_text("1234567890", 4), "1234");
    }

    #[test]
    fn validates_external_browser_urls() {
        assert!(is_safe_external_https_url("https://streamflow.edgeone.dev/?apkAuth=google").is_some());
        assert!(is_safe_external_https_url("http://localhost:3000/?apkAuth=google").is_some());
        assert!(is_safe_external_https_url("http://example.com").is_none());
        assert!(is_safe_external_https_url("javascript:alert(1)").is_none());
        assert!(is_safe_external_https_url("file:///C:/Windows/System32/cmd.exe").is_none());
        assert!(is_safe_external_https_url("https://user:pass@streamflow.edgeone.dev").is_none());
    }
}
