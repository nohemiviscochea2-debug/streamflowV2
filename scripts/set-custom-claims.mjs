#!/usr/bin/env node
/**
 * Script administrativo opcional para asignar Custom Claims en Firebase Auth.
 *
 * REQUISITOS:
 * - Solo funciona en un proyecto Firebase/GCP propio con plan actualizado y credenciales
 *   de cuenta de servicio (GOOGLE_APPLICATION_CREDENTIALS).
 * - Instala `firebase-admin` en tu entorno local antes de ejecutarlo:
 *     npm install --no-save firebase-admin
 *
 * USO:
 *   GOOGLE_APPLICATION_CREDENTIALS=/ruta/service-account.json \
 *     node scripts/set-custom-claims.mjs <UID> <superadmin|admin|moderator|user>
 */

const [, , uid, role] = process.argv;
const allowedRoles = new Set(["superadmin", "admin", "moderator", "user"]);

if (!uid || !allowedRoles.has(role)) {
  console.error(
    "Uso: node scripts/set-custom-claims.mjs <UID> <superadmin|admin|moderator|user>"
  );
  process.exit(1);
}

let admin;
try {
  admin = await import("firebase-admin");
} catch {
  console.error(
    "firebase-admin no está instalado. Ejecuta: npm install --no-save firebase-admin"
  );
  process.exit(1);
}

const app = admin.default.apps.length
  ? admin.default.app()
  : admin.default.initializeApp();

const claims = {
  role,
  superadmin: role === "superadmin",
  admin: role === "superadmin" || role === "admin",
  moderator: role === "superadmin" || role === "admin" || role === "moderator",
};

await admin.default.auth(app).setCustomUserClaims(uid, claims);
console.log(`Custom Claims asignados correctamente a ${uid}:`, claims);
console.log("El usuario debe cerrar sesión y volver a iniciar para refrescar su token.");
