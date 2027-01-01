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

export type ResolvedRoleTier = "superadmin" | "admin" | "moderator" | "user";

export async function getCurrentUserRole(forceRefresh = false): Promise<{
  role: ResolvedRoleTier;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  isModerator: boolean;
  isDelegatedAdmin: boolean;
  source: "custom_claim" | "firestore_role" | "legacy_admin" | "bootstrap" | "none";
}> {
  const user = auth.currentUser;
  const email = user?.email?.trim().toLowerCase() || "";
  if (!user) {
    return {
      role: "user",
      isSuperAdmin: false,
      isAdmin: false,
      isModerator: false,
      isDelegatedAdmin: false,
      source: "none",
    };
  }

  // 1. Custom Claims (highest trust — issued only by backend/Admin SDK)
  try {
    const tokenResult = await user.getIdTokenResult(forceRefresh);
    const claims = tokenResult.claims;
    const rawRole = typeof claims.role === "string" ? claims.role.toLowerCase() : "";
    if (claims.superadmin === true || rawRole === "superadmin") {
      return {
        role: "superadmin",
        isSuperAdmin: true,
        isAdmin: true,
        isModerator: true,
        isDelegatedAdmin: false,
        source: "custom_claim",
      };
    }
    if (claims.admin === true || rawRole === "admin") {
      return {
        role: "admin",
        isSuperAdmin: false,
        isAdmin: true,
        isModerator: true,
        isDelegatedAdmin: true,
        source: "custom_claim",
      };
    }
    if (claims.moderator === true || rawRole === "moderator") {
      return {
        role: "moderator",
        isSuperAdmin: false,
        isAdmin: false,
        isModerator: true,
        isDelegatedAdmin: false,
        source: "custom_claim",
      };
    }
  } catch {
    // Fall through to Firestore role lookup
  }

  // 2. Protected /app_roles/{uid} (immutable by non-superadmins via firestore.rules)
  try {
    const roleSnap = await getDoc(doc(db, "app_roles", user.uid));
    if (roleSnap.exists()) {
      const r = String(roleSnap.data()?.role || "").toLowerCase();
      if (r === "superadmin") {
        return { role: "superadmin", isSuperAdmin: true, isAdmin: true, isModerator: true, isDelegatedAdmin: false, source: "firestore_role" };
      }
      if (r === "admin") {
        return { role: "admin", isSuperAdmin: false, isAdmin: true, isModerator: true, isDelegatedAdmin: true, source: "firestore_role" };
      }
      if (r === "moderator") {
        return { role: "moderator", isSuperAdmin: false, isAdmin: false, isModerator: true, isDelegatedAdmin: false, source: "firestore_role" };
      }
    }
  } catch {
    // ignore
  }

  // 3. Bootstrap superadmin accounts for Starter Tier transition (rules enforce email_verified == true)
  if (email && isSuperAdminEmail(email)) {
    return {
      role: "superadmin",
      isSuperAdmin: true,
      isAdmin: true,
      isModerator: true,
      isDelegatedAdmin: false,
      source: "bootstrap",
    };
  }

  // 4. Legacy /app_admins lookup
  const key = adminKeyFromEmail(email);
  if (key) {
    const cached = delegatedAdminCache.get(key);
    if (!forceRefresh && cached && Date.now() - cached.checkedAt < 60_000) {
      return {
        role: cached.value ? "admin" : "user",
        isSuperAdmin: false,
        isAdmin: cached.value,
        isModerator: cached.value,
        isDelegatedAdmin: cached.value,
        source: cached.value ? "legacy_admin" : "none",
      };
    }

    try {
      const snap = await getDoc(doc(db, "app_admins", key));
      const exists = snap.exists();
      delegatedAdminCache.set(key, { value: exists, checkedAt: Date.now() });
      return {
        role: exists ? "admin" : "user",
        isSuperAdmin: false,
        isAdmin: exists,
        isModerator: exists,
        isDelegatedAdmin: exists,
        source: exists ? "legacy_admin" : "none",
      };
    } catch {
      // ignore
    }
  }

  return {
    role: "user",
    isSuperAdmin: false,
    isAdmin: false,
    isModerator: false,
    isDelegatedAdmin: false,
    source: "none",
  };
}

export async function checkIsCurrentUserAdmin(forceRefresh = false): Promise<{
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isDelegatedAdmin: boolean;
  isModerator?: boolean;
  role?: ResolvedRoleTier;
}> {
  const resolved = await getCurrentUserRole(forceRefresh);
  return {
    isAdmin: resolved.isAdmin,
    isSuperAdmin: resolved.isSuperAdmin,
    isDelegatedAdmin: resolved.isDelegatedAdmin,
    isModerator: resolved.isModerator,
    role: resolved.role,
  };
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
    return "Este dominio no está autorizado en Firebase Auth. En Windows o Android usa el acceso por navegador seguro (código SFB) o correo y contraseña.";
  }
  if (msg.includes("auth/popup-closed-by-user")) {
    return "La ventana de Google fue cerrada antes de completar la verificación.";
  }
  if (msg.includes("auth/popup-blocked")) {
    return "El navegador bloqueó la ventana emergente. Habilita los pop-ups e inténtalo de nuevo.";
  }
  if (msg.includes("auth/network-request-failed")) {
    return "Error de red al conectar con el servicio de autenticación. Revisa tu conexión.";
  }
  if (msg.includes("auth/requires-recent-login")) {
    return "Por seguridad debes volver a verificar tu sesión antes de completar esta acción.";
  }
  if (msg.includes("auth/weak-password")) {
    return "La contraseña debe tener al menos 6 caracteres.";
  }
  if (msg.includes("auth/email-already-in-use")) {
    return "Este correo ya está registrado. Cambia a \"Entrar con Correo\" o inicia sesión con Google.";
  }
  if (msg.includes("auth/invalid-email")) {
    return "El formato del correo electrónico no es válido.";
  }
  if (msg.includes("auth/user-not-found")) {
    return "No encontramos una cuenta con ese correo. Crea una cuenta nueva o usa Google.";
  }
  if (msg.includes("auth/provider-already-linked")) {
    return "Esta cuenta de Google ya está vinculada a tu usuario.";
  }
  if (msg.includes("auth/credential-already-in-use")) {
    return "Esta cuenta de Google ya pertenece a otro usuario de StreamFlow. Cierra sesión y entra directamente con esa cuenta.";
  }
  if (msg.includes("auth/wrong-password") || msg.includes("auth/invalid-credential")) {
    return "El correo o la contraseña ingresados son incorrectos.";
  }
  if (msg.includes("auth/too-many-requests")) {
    return "Demasiados intentos seguidos. Espera un momento e inténtalo de nuevo.";
  }
  if (msg.includes("auth/operation-not-allowed")) {
    return "El acceso con correo y contraseña no está habilitado aún en la consola de Firebase para este proyecto.";
  }
  if (msg.includes("permission-denied") || msg.includes("Missing or insufficient permissions")) {
    return "El código temporal expiró, ya fue usado o tu reloj de Windows está desincronizado. Genera un código nuevo e inténtalo de nuevo.";
  }
  return error instanceof Error ? error.message : "No se pudo completar la operación de cuenta.";
}

