# AuraCine — Web, PWA & Android APK (TV, Móvil, Tablet y Computadora)

AuraCine funciona como aplicación web progresiva (PWA) instalable en computadora, móvil, tablet y navegadores de Smart TV, y además incluye automatización completa con **Capacitor + GitHub Actions** para generar un **APK universal** compatible con:

- **Android Móvil y Tablet** (táctil y rotación automática)
- **Android TV / Google TV** (navegación por cruceta D-Pad, foco de alto contraste y banner Leanback `320x180`)
- **Computadora / Web** (instalable como aplicación de escritorio con soporte offline del catálogo y caché)

---

## Cómo obtener el APK automáticamente desde GitHub

1. Sube este repositorio a tu cuenta de GitHub (rama `main` o `master`).
2. Entra en tu repositorio en GitHub y abre la pestaña **Actions**.
3. Cada `git push` ejecuta automáticamente el flujo **Build AuraCine Android APK (TV, Mobile & Tablet)** (`.github/workflows/build-apk.yml`), o puedes iniciarlo manualmente con **Run workflow**.
4. Cuando termine la compilación (~2–4 minutos), baja a la sección **Artifacts** y descarga **`AuraCine-APK`**.
5. Descomprime el archivo descargado e instala `AuraCine-Android-TV-Mobile-Tablet.apk` en tu teléfono, tablet o Android TV.

---

## Variables / Secretos opcionales en GitHub

En **Settings → Secrets and variables → Actions** puedes configurar opcionalmente:

- `VITE_API_BASE_URL`: URL oficial de tu página AuraCine (por defecto usa `https://streamflow.edgeone.dev`).
- `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`: si quieres firmar también una compilación `release` lista para producción además del APK universal listo para instalar.
