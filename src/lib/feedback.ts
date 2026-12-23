import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import { FeedbackDevice, FeedbackKind, FeedbackReport, FeedbackStatus } from "@/src/types";

export function detectFeedbackDevice(): FeedbackDevice {
  if (typeof window === "undefined") return "web";
  const ua = navigator.userAgent || "";
  if (
    /Android TV|SmartTV|SMART-TV|GoogleTV|BRAVIA|AFT|HbbTV|Web0S|Tizen|NetCast|CrKey|Roku|MiBOX|SHIELD/i.test(
      ua
    )
  ) {
    return "tv";
  }
  const win = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  if (win.Capacitor?.isNativePlatform?.() || /; wv\)/i.test(ua)) {
    return "apk";
  }
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) {
    return "mobile";
  }
  return "web";
}

export async function submitFeedbackReport(input: {
  kind: FeedbackKind;
  title: string;
  description: string;
  device: FeedbackDevice;
}): Promise<string> {
  const title = input.title.trim().slice(0, 140);
  const description = input.description.trim().slice(0, 2000);
  if (title.length < 3) {
    throw new Error("Escribe un título breve de al menos 3 caracteres.");
  }
  if (description.length < 6) {
    throw new Error("Describe el detalle con al menos 6 caracteres.");
  }

  const user = auth.currentUser;
  const ref = doc(collection(db, "feedback_reports"));
  const payload: Record<string, any> = {
    kind: input.kind,
    title,
    description,
    device: input.device,
    status: "pending" as FeedbackStatus,
    createdAt: serverTimestamp(),
  };

  if (user) {
    payload.createdByUid = user.uid;
    payload.createdByName = (user.displayName || "Usuario").slice(0, 60);
    if (user.email) {
      payload.createdByEmail = user.email.slice(0, 150);
    }
  }

  await setDoc(ref, payload);
  return ref.id;
}

export function subscribeToMyReports(
  uid: string,
  cb: (reports: FeedbackReport[]) => void
): () => void {
  const q = query(
    collection(db, "feedback_reports"),
    where("createdByUid", "==", uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: FeedbackReport[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FeedbackReport, "id">),
      }));
      list.sort((a, b) => {
        const ta = a.createdAt?.seconds ? a.createdAt.seconds * 1000 : Number(a.createdAt || 0);
        const tb = b.createdAt?.seconds ? b.createdAt.seconds * 1000 : Number(b.createdAt || 0);
        return tb - ta;
      });
      cb(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "feedback_reports");
      cb([]);
    }
  );
}

export function subscribeAllReports(
  cb: (reports: FeedbackReport[]) => void
): () => void {
  const q = query(
    collection(db, "feedback_reports"),
    orderBy("createdAt", "desc"),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      cb(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FeedbackReport, "id">),
        }))
      );
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "feedback_reports");
      cb([]);
    }
  );
}

export async function updateReportStatus(
  reportId: string,
  status: FeedbackStatus,
  adminNote?: string
): Promise<void> {
  const payload: Record<string, any> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (adminNote !== undefined) {
    payload.adminNote = adminNote.trim().slice(0, 500);
  }
  await updateDoc(doc(db, "feedback_reports", reportId), payload);
}

export async function deleteFeedbackReport(reportId: string): Promise<void> {
  await deleteDoc(doc(db, "feedback_reports", reportId));
}
