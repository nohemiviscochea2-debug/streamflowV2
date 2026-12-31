# Compilación Nativa (Windows EXE con Rust + Android APK) en GitHub Actions

Este proyecto incluye dos flujos automáticos en GitHub Actions para compilar instaladores sin necesidad de instalar Android Studio ni Rust localmente:

## 1. Windows `.exe` (Rust + Tauri)
- Archivo del workflow: `.github/workflows/build-exe.yml`
- Núcleo nativo en Rust: `src-tauri/` (`main.rs`, `lib.rs`, `Cargo.toml`, `tauri.conf.json`)
- Comandos nativos en Rust incluidos:
  - `get_native_system_info`: información del sistema operativo y arquitectura.
  - `validate_media_url`: validación segura de URLs (bloqueo de esquemas peligrosos e IPs privadas).
  - `evaluate_offline_source`: verificación estricta de fuentes directas permitidas para descarga.
  - `compute_sha256_hex`: hash criptográfico SHA-256 nativo.
  - `sanitize_plain_text`: limpieza de caracteres de control y recorte seguro.
- Artefactos generados en GitHub Actions → **Actions** → **Build StreamFlow Windows EXE (Rust + Tauri)** → **Artifacts (`StreamFlow-Windows-EXE`)**:
  - `StreamFlow-Setup-Windows.exe` (instalador NSIS)
  - `StreamFlow-Installer-Windows.msi` (instalador MSI)
  - `StreamFlow-Portable-Windows.exe` (ejecutable directo)

## 2. Android `.apk` (Móvil, Tablet y Android TV)
- Archivo del workflow: `.github/workflows/build-apk.yml`
- Artefactos generados en GitHub Actions → **Actions** → **Build AuraCine Android APK** → **Artifacts (`StreamFlow-Android-APK`)**:
  - `StreamFlow-Android-TV-Mobile-Tablet.apk`
  - `StreamFlow-Release.apk` (si configuras los secretos de firma `ANDROID_KEYSTORE_*` en el repositorio)

## Nota técnica honesta
Tanto el ejecutable `.exe` (Tauri + Rust + WebView2 del sistema) como la `.apk` (Capacitor + Android WebView) son **contenedores nativos ligeros** que ejecutan el núcleo nativo (Rust en escritorio y Kotlin/Java en Android) junto con la interfaz compartida de StreamFlow, conservando todas las funciones existentes sin reescribir ni perder módulos.

## Cómo disparar la compilación
1. Conecta o sube este proyecto a tu repositorio de GitHub.
2. Al hacer `push` a `main` o `master` (o manualmente desde la pestaña **Actions → Run workflow**), GitHub compilará automáticamente el `.exe` y la `.apk` y los dejará listos para descargar durante 30 días.
