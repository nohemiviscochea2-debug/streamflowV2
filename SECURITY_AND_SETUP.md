# Seguridad y Configuración — StreamFlow 2.0

## 1. Variables de entorno (solo servidor)

Configura estas variables en el entorno de ejecución (nunca las subas al repositorio ni las expongas con prefijo `VITE_`):

- `GEMINI_API_KEY` — Clave para las rutas `/api/ai/*` (descubrimiento personalizado, asistente y metadatos).
- `MEDIA_SIGNING_SECRET` — Secreto aleatorio (≥ 32 caracteres) para firmar tokens temporales de `/api/media/token`.
- `FIREBASE_PROJECT_ID` — ID del proyecto Firebase usado para validar tokens ID RS256 en el servidor.
- `ALLOWED_ORIGINS` — Lista de orígenes CORS separados por coma (ej. `https://streamflow.edgeone.dev`).
- `APP_URL` — URL pública canónica de la app.
- `BOOTSTRAP_ADMIN_EMAIL` — Opcional, solo mientras migras a Custom Claims.

## 2. Despliegue manual de `storage.rules`

Las reglas de **Cloud Firestore** (`firestore.rules`) se despliegan automáticamente desde AI Studio.  
Las reglas de **Firebase Storage** (`storage.rules`) **no** se despliegan automáticamente; debes publicarlas manualmente:

1. Abre **Firebase Console → Storage → Rules**.
2. Pega el contenido de `storage.rules` incluido en la raíz del proyecto.
3. Pulsa **Publish** (Publicar).

## 3. Roles y Custom Claims

- El servidor verifica los tokens JWT RS256 de Firebase usando los certificados públicos x509 de Google (sin requerir credenciales IAM de cuenta de servicio).
- Las reglas de Firestore priorizan: **Custom Claims** (`role`, `superadmin`, `admin`, `moderator`) → documento `/app_roles/{uid}` → fallback temporal de correo bootstrap verificado.
- En el nivel **Starter Tier** administrado por AI Studio no se pueden asignar Custom Claims automáticamente mediante `firebase-admin`. Si migras a un proyecto GCP/Firebase propio:
  1. Asigna los claims con `scripts/set-custom-claims.mjs <UID> <superadmin|admin|moderator|user>`.
  2. Retira el fallback de correo bootstrap de `firestore.rules` una vez confirmados los claims.

## 4. Transparencia en funciones sensibles

- **Puerta de edad (+18):** La confirmación de fecha de nacimiento es una autodeclaración del usuario con PIN cifrado (`scrypt` + bloqueo tras 5 intentos fallidos durante 15 min) y **no** equivale a una verificación legal de identidad.
- **Descargas sin conexión:** Solo se habilitan para archivos multimedia directos y autorizados (`.mp4`, `.mp3`, `.webm`, etc.). Los embeds, iframes, manifiestos HLS/DASH y hosts protegidos quedan bloqueados.
- **Puente de autenticación APK:** Sustituye cualquier token en URL por códigos opacos de un solo uso (`SFB-...`) válidos por 2 minutos con validación CSRF `state`.
- **Logs de seguridad (`/api/security/alerts`):** Requieren rol administrativo verificado y nunca almacenan contraseñas, PIN ni tokens.

## 5. Retención y privacidad de datos

- Los usuarios pueden exportar sus datos personales en JSON y solicitar la eliminación de su cuenta y subcolecciones desde **Centro StreamFlow 2.0 → Privacidad**.
- Los registros de auditoría (`admin_audit_logs`) son de solo anexado (`append-only`) para trazabilidad administrativa.
