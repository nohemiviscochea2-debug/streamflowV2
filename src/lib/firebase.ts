import { initializeApp } from "firebase/app";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
  doc,
  getDoc,
  getDocFromServer,
} from "firebase/firestore";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import firebaseConfig from "@/firebase-applet-config.json";

const app = initializeApp(firebaseConfig);

// CRITICAL: Must specify firestoreDatabaseId from firebase-applet-config.json to connect to provisioned database
function createDbInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createDbInstance();

async function testConnection() {
  if (typeof window === "undefined") return;
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration or network connection.");
    }
  }
}
void testConnection();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope("email");
googleProvider.addScope("profile");
googleProvider.setCustomParameters({ prompt: "select_account" });

// Immutable Dual Super-Administrator accounts (can manage delegated admins in /app_admins)
export const ADMIN_EMAILS = [
  "nohemiviscochea2@gmail.com",
  "yornnielmartinez230@gmail.com",
] as const;

export function adminKeyFromEmail(email?: string | null): string {
  if (!email) return "";
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, "_");
}

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return ADMIN_EMAILS.some((admin) => admin.toLowerCase() === normalized);
}

export function isAdminEmail(email?: string | null): boolean {
  return isSuperAdminEmail(email);
}

const delegatedAdminCache = new Map<string, { value: boolean; checkedAt: number }>();

export function invalidateDelegatedAdminCache(email?: string | null): void {
  if (email) {
    delegatedAdminCache.delete(adminKeyFromEmail(email));
  } else {
    delegatedAdminCache.clear();
  }
}

export async function checkIsCurrentUserAdmin(forceRefresh = false): Promise<{
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isDelegatedAdmin: boolean;
}> {
  const user = auth.currentUser;
  const email = user?.email?.trim().toLowerCase() || "";
  if (!user || !email) {
    return { isAdmin: false, isSuperAdmin: false, isDelegatedAdmin: false };
  }

  if (isSuperAdminEmail(email)) {
    return { isAdmin: true, isSuperAdmin: true, isDelegatedAdmin: false };
  }

  const key = adminKeyFromEmail(email);
  if (!key) {
    return { isAdmin: false, isSuperAdmin: false, isDelegatedAdmin: false };
  }

  const cached = delegatedAdminCache.get(key);
  if (!forceRefresh && cached && Date.now() - cached.checkedAt < 60_000) {
    return { isAdmin: cached.value, isSuperAdmin: false, isDelegatedAdmin: cached.value };
  }

  try {
    const snap = await getDoc(doc(db, "app_admins", key));
    const exists = snap.exists();
    delegatedAdminCache.set(key, { value: exists, checkedAt: Date.now() });
    return { isAdmin: exists, isSuperAdmin: false, isDelegatedAdmin: exists };
  } catch {
    return { isAdmin: false, isSuperAdmin: false, isDelegatedAdmin: false };
  }
}

export interface AdminPermissionDiagnostic {
  signedIn: boolean;
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
  claimEmail: string | null;
  claimEmailVerified: boolean;
  signInProvider: string | null;
  isAdminAccount: boolean;
  isSuperAdmin: boolean;
  isDelegatedAdmin: boolean;
  readyForWrites: boolean;
  databaseId: string;
}

export async function verifyAdminPermissionsSnapshot(
  forceRefresh = true
): Promise<AdminPermissionDiagnostic> {
  const user = auth.currentUser;
  const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";
  if (!user) {
    return {
      signedIn: false,
      uid: null,
      email: null,
      emailVerified: false,
      claimEmail: null,
      claimEmailVerified: false,
      signInProvider: null,
      isAdminAccount: false,
      isSuperAdmin: false,
      isDelegatedAdmin: false,
      readyForWrites: false,
      databaseId,
    };
  }

  try {
    if (forceRefresh) {
      await user.reload().catch(() => {});
    }
    const tokenResult = await user.getIdTokenResult(forceRefresh);
    const claimEmail =
      typeof tokenResult.claims.email === "string"
        ? tokenResult.claims.email
        : user.email || null;
    const claimEmailVerified =
      tokenResult.claims.email_verified === true || user.emailVerified === true;
    const roleCheck = await checkIsCurrentUserAdmin(forceRefresh);

    return {
      signedIn: true,
      uid: user.uid,
      email: user.email || null,
      emailVerified: Boolean(user.emailVerified),
      claimEmail,
      claimEmailVerified,
      signInProvider: tokenResult.signInProvider || null,
      isAdminAccount: roleCheck.isAdmin,
      isSuperAdmin: roleCheck.isSuperAdmin,
      isDelegatedAdmin: roleCheck.isDelegatedAdmin,
      readyForWrites: Boolean(roleCheck.isAdmin && tokenResult.claims.email_verified === true),
      databaseId,
    };
  } catch {
    const isSuper = isSuperAdminEmail(user.email);
    return {
      signedIn: true,
      uid: user.uid,
      email: user.email || null,
      emailVerified: Boolean(user.emailVerified),
      claimEmail: user.email || null,
      claimEmailVerified: Boolean(user.emailVerified),
      signInProvider: user.providerData?.[0]?.providerId || null,
      isAdminAccount: isSuper,
      isSuperAdmin: isSuper,
      isDelegatedAdmin: false,
      readyForWrites: Boolean(isSuper && user.emailVerified),
      databaseId,
    };
  }
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  return errInfo;
}

export function formatUserPublicId(uid?: string | null): string {
  if (!uid) return "AC-INVITADO";
  const cleaned = uid.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const part1 = cleaned.slice(0, 4) || "0000";
  const part2 = cleaned.slice(-4) || "0000";
  return `AC-${part1}-${part2}`;
}

export function getFirestoreErrorMessage(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes("permission-denied") || msg.includes("Missing or insufficient permissions")) {
    const user = auth.currentUser;
    if (!user) {
      return "Permiso denegado: No hay sesión activa. Inicia sesión con una cuenta administradora de Google.";
    }
    if (!isAdminEmail(user.email)) {
      return `Permiso denegado: La cuenta ${user.email || "actual"} no está autorizada para administrar el catálogo.`;
    }
    if (!user.emailVerified) {
      return `Permiso denegado: Tu correo (${user.email}) aún no figura verificado en Firebase. Inicia sesión con Google o verifica tu correo desde el aviso superior.`;
    }
    return "Permiso denegado: Refresca permisos arriba o verifica que la portada subida no supere 650 KB y que estés usando la versión actualizada.";
  }
  if (
    msg.includes("unavailable") ||
    msg.includes("client is offline") ||
    msg.includes("failed-precondition")
  ) {
    return "Conexión con la base de datos interrumpida o fuera de línea. Revisa tu conexión de red.";
  }
  if (msg.includes("not-found")) {
    return "El contenido no fue encontrado en la base de datos.";
  }
  return error instanceof Error ? error.message : "Error de base de datos desconocido.";
}

export function getAuthErrorMessage(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes("auth/unauthorized-domain")) {
    return "El dominio actual no está autorizado en Firebase Auth. Intenta acceder nuevamente.";
  }
  if (msg.includes("auth/popup-closed-by-user")) {
    return "La ventana de Google fue cerrada antes de completar la verificación.";
  }
  if (msg.includes("auth/popup-blocked")) {
    return "El navegador bloqueó la ventana emergente. Habilita los pop-ups e inténtalo de nuevo.";
  }
  if (msg.includes("auth/network-request-failed")) {
    return "Error de red al conectar con el servicio de autenticación.";
  }
  if (msg.includes("auth/requires-recent-login")) {
    return "Por seguridad debes volver a verificar tu sesión antes de completar esta acción.";
  }
  if (msg.includes("auth/weak-password")) {
    return "La contraseña debe tener al menos 6 caracteres.";
  }
  if (msg.includes("auth/wrong-password") || msg.includes("auth/invalid-credential")) {
    return "La contraseña actual ingresada es incorrecta.";
  }
  if (msg.includes("auth/operation-not-allowed")) {
    return "El acceso con correo y contraseña aún no está habilitado en la consola de Firebase para este proyecto.";
  }
  return error instanceof Error ? error.message : "No se pudo completar la operación de cuenta.";
}
