import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { auth, db, getCurrentUserRole } from "@/src/lib/firebase";
import { isNativePlatform } from "@/src/lib/apiConfig";
import { FeedbackDevice } from "@/src/types";

function detectPlatform(): FeedbackDevice {
  if (isNativePlatform()) return "apk";
  if (typeof navigator === "undefined") return "web";
  const ua = navigator.userAgent.toLowerCase();
  if (/smart-tv|smarttv|android tv|googletv|bravia|tizen|webos/.test(ua)) return "tv";
  if (/android|iphone|ipad|ipod|mobile/.test(ua)) return "mobile";
  return "web";
}

export async function reportPlayerError(params: {
  contentId: string;
  contentTitle?: string;
  serverName?: string;
  errorCode: string;
  message: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await addDoc(collection(db, "player_errors"), {
      contentId: params.contentId.slice(0, 128),
      contentTitle: (params.contentTitle || "").slice(0, 200),
      serverName: (params.serverName || "").slice(0, 80),
      errorCode: params.errorCode.slice(0, 60),
      message: params.message.slice(0, 300),
      platform: detectPlatform(),
      reporterUid: user.uid,
      resolved: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking error telemetry
  }
}

export async function writeAdminAuditLog(params: {
  action: string;
  targetType: string;
  targetId?: string;
  reason?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const resolved = await getCurrentUserRole(false);
    if (resolved.role === "user") return;
    await addDoc(collection(db, "admin_audit_logs"), {
      actorUid: user.uid,
      actorEmail: (user.email || "").slice(0, 150),
      actorRole: resolved.role,
      action: params.action.slice(0, 80),
      targetType: params.targetType.slice(0, 50),
      ...(params.targetId ? { targetId: params.targetId.slice(0, 128) } : {}),
      ...(params.reason ? { reason: params.reason.slice(0, 300) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Never crash UI if audit write is unavailable
  }
}
