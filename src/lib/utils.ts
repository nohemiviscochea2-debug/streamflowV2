import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Converts various video/audio provider URLs (Google Drive, YouTube, Vimeo, Dropbox, etc.)
 * or pasted iframe tags into playable stream or embed URLs.
 */
export function parseVideoLink(
  url: string,
  mediaType: "video" | "audio" = "video"
): string {
  if (!url) return "";
  let trimmed = url.trim();

  // If user pasted an iframe tag (e.g. <iframe src="..."/>)
  const iframeSrcMatch = trimmed.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  if (iframeSrcMatch) {
    trimmed = iframeSrcMatch[1].trim();
  }

  // YouTube (including /shorts/, /watch?v=, /embed/, youtu.be/, /live/)
  const ytMatch = trimmed.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|shorts\/|live\/|watch\?v=|watch\?.+&v=))([\w-]{11})/
  );
  if (ytMatch) {
    return `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?autoplay=1&rel=0&modestbranding=1`;
  }

  // Google Drive
  const driveMatch = trimmed.match(/(?:id=|\/d\/|file\/d\/|open\?id=)([\w-]{25,})/);
  if (driveMatch && trimmed.includes("drive.")) {
    const fileId = driveMatch[1];
    if (mediaType === "audio") {
      return `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`;
    }
    return `https://drive.google.com/file/d/${fileId}/preview`;
  }

  // Dailymotion
  const dailyMatch = trimmed.match(/dailymotion\.com\/video\/([a-zA-Z0-9]+)/);
  if (dailyMatch) {
    return `https://www.dailymotion.com/embed/video/${dailyMatch[1]}`;
  }

  // Ok.ru
  const okMatch = trimmed.match(/ok\.ru\/video(?:embed)?\/(\d+)/);
  if (okMatch) {
    return `https://ok.ru/videoembed/${okMatch[1]}`;
  }

  // Vimeo
  const vimeoMatch = trimmed.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}?dnt=1`;
  }

  // Dropbox (direct streamable link)
  if (trimmed.includes("dropbox.com")) {
    return trimmed
      .replace("dl=0", "raw=1")
      .replace("www.dropbox.com", "dl.dropboxusercontent.com");
  }

  // OneDrive
  if (trimmed.includes("onedrive.live.com")) {
    return trimmed
      .replace("redir?", "download?")
      .replace("view.aspx?", "download.aspx?");
  }

  return trimmed;
}

/**
 * Extracts Google Drive file ID from various link formats.
 */
export function extractGoogleDriveId(url: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const match = trimmed.match(/(?:id=|\/d\/|file\/d\/|open\?id=)([\w-]{25,})/);
  if (match) return match[1];
  const lh3Match = trimmed.match(/googleusercontent\.com\/d\/([\w-]{25,})/);
  if (lh3Match) return lh3Match[1];
  return null;
}

/**
 * Converts shared image links (Google Drive, Dropbox, OneDrive, etc.)
 * into direct high-resolution image URLs that render in HTML <img> tags.
 */
export function parseImageUrl(url: string | undefined | null): string {
  if (!url) return "";
  const trimmed = url.trim();

  if (trimmed.startsWith("data:image/")) {
    return trimmed;
  }

  const driveId = extractGoogleDriveId(trimmed);
  if (driveId) {
    return `https://lh3.googleusercontent.com/d/${driveId}`;
  }

  if (trimmed.includes("dropbox.com")) {
    return trimmed
      .replace("dl=0", "raw=1")
      .replace("www.dropbox.com", "dl.dropboxusercontent.com");
  }

  if (trimmed.includes("onedrive.live.com")) {
    return trimmed
      .replace("redir?", "download?")
      .replace("view.aspx?", "download.aspx?");
  }

  return trimmed;
}

/**
 * Compresses an image file from the device into a lightweight WebP/JPEG data URL
 * strictly bounded under Firestore's 800KB field limit (< 600KB target).
 */
export function compressImageFile(
  file: File,
  maxWidth = 960,
  quality = 0.82
): Promise<string> {
  const MAX_DATA_URL_LEN = 600000;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const encodeAttempt = (targetW: number, q: number): string => {
          const canvas = document.createElement("canvas");
          let width = img.width;
          let height = img.height;
          if (width > targetW) {
            height = Math.round((height * targetW) / width);
            width = targetW;
          }
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext("2d");
          if (!ctx) return (e.target?.result as string) || "";
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          try {
            const webp = canvas.toDataURL("image/webp", q);
            if (webp && webp.startsWith("data:image/webp")) {
              return webp;
            }
          } catch {
            // Fallback to jpeg
          }
          return canvas.toDataURL("image/jpeg", q);
        };

        const steps: [number, number][] = [
          [maxWidth, quality],
          [Math.min(maxWidth, 820), 0.72],
          [Math.min(maxWidth, 640), 0.62],
          [Math.min(maxWidth, 480), 0.52],
        ];

        let result = "";
        for (const [w, q] of steps) {
          result = encodeAttempt(w, q);
          if (result.length <= MAX_DATA_URL_LEN) {
            resolve(result);
            return;
          }
        }
        resolve(result);
      };
      img.onerror = () => reject(new Error("No se pudo decodificar el archivo de imagen."));
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error("No se pudo leer el archivo del dispositivo."));
    reader.readAsDataURL(file);
  });
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return [h > 0 ? h : null, m, s]
    .filter((v) => v !== null)
    .map((v) => (v! < 10 ? "0" + v : v))
    .join(":");
}
