import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  X,
  Sparkles,
  Wand2,
  Download,
  Check,
  Upload,
  RefreshCw,
  AlertCircle,
  Image as ImageIcon,
  Clock,
  SlidersHorizontal,
  Layers,
  Film,
  CheckCircle2,
  Info,
  Move,
} from "lucide-react";
import { auth } from "@/src/lib/firebase";
import { apiUrl } from "@/src/lib/apiConfig";
import { cn } from "@/src/lib/utils";
import type { CoverSearchResult } from "@/src/types";

type ThumbProvider = "auto" | "google" | "openai";
type ThumbStyle = "editorial" | "crunchyroll" | "imax" | "minimal" | "noir";
type TextAlignMode = "left" | "bottom" | "center" | "clean";

interface ThumbnailDesign {
  headline: string;
  subtitle: string;
  badge: string;
  accentHex: string;
  secondaryHex: string;
  scenePrompt: string;
}

interface CatalogInfo {
  officialTitle: string;
  episodeTitle: string;
  synopsis: string;
  durationLabel: string;
  year: string;
  tags: string[];
  sourceLabel: string;
  candidates: CoverSearchResult[];
}

export interface ThumbnailStudioApplyEpisodeMeta {
  title?: string;
  description?: string;
  durationLabel?: string;
}

export interface ThumbnailStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTitle: string;
  initialCategory: string;
  initialType: "movie" | "series" | "music";
  initialYear?: string;
  initialDescription?: string;
  initialEyebrow?: string;
  initialEpisodeNumber?: number;
  initialEpisodeTitle?: string;
  initialDurationLabel?: string;
  initialImageUrl?: string;
  onApplyToPoster?: (dataUrl: string) => void;
  onApplyToBackdropUrl?: (httpsUrl: string) => void;
  onApplyToEpisode?: (
    epNumber: number,
    dataUrl: string,
    meta?: ThumbnailStudioApplyEpisodeMeta
  ) => void;
}

const STYLE_OPTIONS: {
  id: ThumbStyle;
  label: string;
  accent: string;
  secondary: string;
  contrast: number;
  sat: number;
  darken: number;
  letterbox: boolean;
}[] = [
  { id: "editorial", label: "Editorial Pro", accent: "#e50914", secondary: "#f43f5e", contrast: 112, sat: 108, darken: 58, letterbox: false },
  { id: "crunchyroll", label: "Anime Key Art", accent: "#f97316", secondary: "#f59e0b", contrast: 116, sat: 124, darken: 48, letterbox: false },
  { id: "imax", label: "Cine IMAX", accent: "#d4d4d8", secondary: "#71717a", contrast: 118, sat: 94, darken: 56, letterbox: true },
  { id: "minimal", label: "Minimal Studio", accent: "#ffffff", secondary: "#a1a1aa", contrast: 108, sat: 92, darken: 54, letterbox: false },
  { id: "noir", label: "Noir Thriller", accent: "#eab308", secondary: "#b45309", contrast: 124, sat: 72, darken: 62, letterbox: true },
];

const PROVIDER_OPTIONS: { id: ThumbProvider; label: string }[] = [
  { id: "auto", label: "Automático (Google + ChatGPT)" },
  { id: "google", label: "Google Gemini + Catálogos" },
  { id: "openai", label: "OpenAI (ChatGPT)" },
];

const ACCENT_PRESETS = ["#e50914", "#f97316", "#eab308", "#38bdf8", "#a855f7", "#10b981", "#ffffff"];

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(" ");
        let truncated = rest;
        while (truncated.length > 3 && ctx.measureText(truncated).width > maxWidth) {
          truncated = truncated.slice(0, -1).trimEnd();
        }
        if (truncated !== rest) truncated = `${truncated.slice(0, -1)}…`;
        lines.push(truncated);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function createGrainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  try {
    const c = document.createElement("canvas");
    c.width = 96;
    c.height = 96;
    const g = c.getContext("2d");
    if (!g) return null;
    const img = g.createImageData(96, 96);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 16;
    }
    g.putImageData(img, 0, 0);
    return ctx.createPattern(c, "repeat");
  } catch {
    return null;
  }
}

function buildSafeProxyUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  if (rawUrl.startsWith("data:") || rawUrl.startsWith("blob:")) return rawUrl;
  if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
    return apiUrl(`/api/media/proxy-thumb?url=${encodeURIComponent(rawUrl)}`);
  }
  return rawUrl;
}

function exportCanvasJpegWithinBudget(
  sourceCanvas: HTMLCanvasElement,
  targetW: number,
  targetH: number,
  maxChars: number,
  initialQuality: number
): string {
  const out = document.createElement("canvas");
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext("2d");
  if (!ctx) return sourceCanvas.toDataURL("image/jpeg", 0.84);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);

  let q = initialQuality;
  let dataUrl = out.toDataURL("image/jpeg", q);
  while (dataUrl.length > maxChars && q > 0.45) {
    q = Number((q - 0.08).toFixed(2));
    dataUrl = out.toDataURL("image/jpeg", q);
  }
  return dataUrl;
}

export default function ThumbnailStudioModal({
  isOpen,
  onClose,
  initialTitle,
  initialCategory,
  initialType,
  initialYear = "",
  initialDescription = "",
  initialEyebrow = "",
  initialEpisodeNumber,
  initialEpisodeTitle = "",
  initialDurationLabel = "",
  initialImageUrl = "",
  onApplyToPoster,
  onApplyToBackdropUrl,
  onApplyToEpisode,
}: ThumbnailStudioModalProps) {
  const isEpisodeMode = typeof initialEpisodeNumber === "number" && initialEpisodeNumber > 0;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const grainRef = useRef<CanvasPattern | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const [provider, setProvider] = useState<ThumbProvider>("auto");
  const [style, setStyle] = useState<ThumbStyle>(
    initialCategory.toLowerCase().includes("anime") ? "crunchyroll" : "editorial"
  );
  const [textAlign, setTextAlign] = useState<TextAlignMode>("left");

  const [eyebrow, setEyebrow] = useState("");
  const [headline, setHeadline] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [badge, setBadge] = useState("");
  const [durationLabel, setDurationLabel] = useState("");
  const [accentHex, setAccentHex] = useState("#e50914");
  const [secondaryHex, setSecondaryHex] = useState("#f43f5e");

  // Studio grading & framing controls
  const [darken, setDarken] = useState(56);
  const [zoom, setZoom] = useState(105);
  const [panX, setPanX] = useState(50);
  const [panY, setPanY] = useState(32);
  const [contrast, setContrast] = useState(112);
  const [saturation, setSaturation] = useState(108);
  const [letterbox, setLetterbox] = useState(false);
  const [showGrain, setShowGrain] = useState(true);
  const [showBadge, setShowBadge] = useState(true);
  const [showSubtitle, setShowSubtitle] = useState(true);
  const [showDuration, setShowDuration] = useState(true);

  const [statusLoading, setStatusLoading] = useState(false);
  const [geminiReady, setGeminiReady] = useState<boolean | null>(null);
  const [openaiReady, setOpenaiReady] = useState<boolean | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [providersUsed, setProvidersUsed] = useState<string[]>([]);
  const [catalogInfo, setCatalogInfo] = useState<CatalogInfo | null>(null);
  const [openAiImageUrl, setOpenAiImageUrl] = useState<string | null>(null);
  const [scenePrompt, setScenePrompt] = useState("");

  const [selectedBgUrl, setSelectedBgUrl] = useState<string>("");
  const [bgLoading, setBgLoading] = useState(false);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);

  const [copiedOrDownloaded, setCopiedOrDownloaded] = useState(false);
  const [selectedCandidateIsHttps, setSelectedCandidateIsHttps] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    const cleanTitle = initialTitle.trim() || "Nuevo Título";
    const isAnime = initialCategory.toLowerCase().includes("anime");
    const defaultStyle: ThumbStyle = isAnime ? "crunchyroll" : "editorial";
    const preset = STYLE_OPTIONS.find((s) => s.id === defaultStyle) || STYLE_OPTIONS[0];

    setStyle(defaultStyle);
    setAccentHex(preset.accent);
    setSecondaryHex(preset.secondary);
    setContrast(preset.contrast);
    setSaturation(preset.sat);
    setDarken(preset.darken);
    setLetterbox(preset.letterbox);
    setZoom(105);
    setPanX(50);
    setPanY(32);
    setShowGrain(true);
    setTextAlign("left");
    setShowBadge(true);
    setShowSubtitle(true);
    setShowDuration(Boolean(initialDurationLabel) || isEpisodeMode);

    setEyebrow(
      initialEyebrow ||
        [initialCategory.toUpperCase(), initialYear].filter(Boolean).join("  ·  ")
    );
    setHeadline(
      isEpisodeMode && initialEpisodeTitle ? initialEpisodeTitle : cleanTitle
    );
    setSubtitle(
      isEpisodeMode
        ? `${cleanTitle}  ·  Episodio ${initialEpisodeNumber}`
        : initialType === "series"
        ? "Serie destacada en alta definición"
        : "Edición cinematográfica HD"
    );
    setBadge(
      isEpisodeMode
        ? `EP. ${String(initialEpisodeNumber).padStart(2, "0")}`
        : initialType === "series"
        ? "SERIE"
        : "HD"
    );
    setDurationLabel(initialDurationLabel || (isEpisodeMode ? "24:00" : ""));

    setErrorMsg(null);
    setInfoMsg(null);
    setProvidersUsed([]);
    setOpenAiImageUrl(null);
    setScenePrompt("");
    setCatalogInfo(null);
    setCopiedOrDownloaded(false);

    if (initialImageUrl) {
      setSelectedBgUrl(initialImageUrl);
      setSelectedCandidateIsHttps(
        initialImageUrl.startsWith("https://") || initialImageUrl.startsWith("http://")
      );
    } else {
      setSelectedBgUrl("");
      setSelectedCandidateIsHttps(false);
    }

    let cancelled = false;
    setStatusLoading(true);
    void (async () => {
      try {
        const token = await auth.currentUser?.getIdToken().catch(() => null);
        if (!token) {
          if (!cancelled) {
            setGeminiReady(null);
            setOpenaiReady(null);
          }
          return;
        }
        const res = await fetch(apiUrl("/api/ai/thumbnail/status"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          googleGeminiReady?: boolean;
          openaiReady?: boolean;
        };
        if (!cancelled) {
          setGeminiReady(Boolean(data.googleGeminiReady));
          setOpenaiReady(Boolean(data.openaiReady));
        }
      } catch {
        // non-fatal
      } finally {
        if (!cancelled) setStatusLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    initialTitle,
    initialCategory,
    initialType,
    initialYear,
    initialEyebrow,
    initialEpisodeNumber,
    initialEpisodeTitle,
    initialDurationLabel,
    initialImageUrl,
    isEpisodeMode,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    if (!selectedBgUrl) {
      setBgImage(null);
      setBgLoading(false);
      return;
    }

    let cancelled = false;
    setBgLoading(true);
    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      if (!cancelled) {
        setBgImage(img);
        setBgLoading(false);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setBgImage(null);
        setBgLoading(false);
      }
    };

    img.src = buildSafeProxyUrl(selectedBgUrl);

    return () => {
      cancelled = true;
    };
  }, [selectedBgUrl, isOpen]);

  // Studio-grade 1280x720 Key Art Renderer
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = 1280;
    const H = 720;
    ctx.clearRect(0, 0, W, H);

    if (!grainRef.current) {
      grainRef.current = createGrainPattern(ctx);
    }

    // 1. Deep cinematic base
    ctx.fillStyle = "#08080a";
    ctx.fillRect(0, 0, W, H);

    // 2. Cover-cropped artwork with user zoom/pan & studio color grading
    if (bgImage && bgImage.naturalWidth > 0 && bgImage.naturalHeight > 0) {
      const imgRatio = bgImage.naturalWidth / bgImage.naturalHeight;
      const canvasRatio = W / H;
      let baseW = W;
      let baseH = H;
      if (imgRatio > canvasRatio) {
        baseH = H;
        baseW = H * imgRatio;
      } else {
        baseW = W;
        baseH = W / imgRatio;
      }

      const scale = Math.max(1, zoom / 100);
      const drawW = baseW * scale;
      const drawH = baseH * scale;
      const maxShiftX = Math.max(0, drawW - W);
      const maxShiftY = Math.max(0, drawH - H);
      const drawX = -maxShiftX * (panX / 100);
      const drawY = -maxShiftY * (panY / 100);

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.filter = `contrast(${contrast}%) saturate(${saturation}%) brightness(${Math.max(70, 108 - darken * 0.25)}%)`;
      ctx.drawImage(bgImage, drawX, drawY, drawW, drawH);
      ctx.restore();
    } else {
      const base = ctx.createLinearGradient(0, 0, W, H);
      base.addColorStop(0, "#121216");
      base.addColorStop(0.55, "#0d0d11");
      base.addColorStop(1, "#070709");
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, W, H);

      const g1 = ctx.createRadialGradient(W * 0.78, H * 0.36, 40, W * 0.78, H * 0.36, 580);
      g1.addColorStop(0, `${accentHex}55`);
      g1.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, W, H);

      const g2 = ctx.createRadialGradient(W * 0.16, H * 0.85, 20, W * 0.16, H * 0.85, 420);
      g2.addColorStop(0, `${secondaryHex}35`);
      g2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, W, H);
    }

    // 3. Subtle studio color-grade sweep
    if (style === "crunchyroll") {
      const sweep = ctx.createLinearGradient(0, 0, W, H);
      sweep.addColorStop(0, `${accentHex}1f`);
      sweep.addColorStop(0.5, "rgba(0,0,0,0)");
      sweep.addColorStop(1, `${secondaryHex}28`);
      ctx.fillStyle = sweep;
      ctx.fillRect(0, 0, W, H);
    } else if (style === "imax") {
      const tint = ctx.createLinearGradient(0, 0, W, 0);
      tint.addColorStop(0, "rgba(15, 23, 42, 0.28)");
      tint.addColorStop(0.6, "rgba(0,0,0,0)");
      tint.addColorStop(1, "rgba(120, 53, 15, 0.18)");
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, W, H);
    } else if (style === "noir") {
      const vig = ctx.createRadialGradient(W * 0.56, H * 0.45, W * 0.18, W / 2, H / 2, W * 0.72);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.72)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    }

    // 4. Multi-stop directional matte gradient for razor-sharp typography legibility
    const darkAlpha = Math.max(0.08, Math.min(0.92, darken / 100));
    if (textAlign === "left") {
      const leftMatte = ctx.createLinearGradient(0, 0, W * 0.85, 0);
      leftMatte.addColorStop(0, `rgba(6,6,8,${Math.min(0.96, darkAlpha + 0.34)})`);
      leftMatte.addColorStop(0.38, `rgba(6,6,8,${Math.min(0.82, darkAlpha + 0.12)})`);
      leftMatte.addColorStop(0.7, `rgba(6,6,8,${darkAlpha * 0.28})`);
      leftMatte.addColorStop(1, "rgba(6,6,8,0.06)");
      ctx.fillStyle = leftMatte;
      ctx.fillRect(0, 0, W, H);
    } else if (textAlign === "bottom") {
      const botMatte = ctx.createLinearGradient(0, H * 0.18, 0, H);
      botMatte.addColorStop(0, "rgba(6,6,8,0.05)");
      botMatte.addColorStop(0.48, `rgba(6,6,8,${darkAlpha * 0.42})`);
      botMatte.addColorStop(0.82, `rgba(6,6,8,${Math.min(0.92, darkAlpha + 0.26)})`);
      botMatte.addColorStop(1, `rgba(6,6,8,${Math.min(0.97, darkAlpha + 0.38)})`);
      ctx.fillStyle = botMatte;
      ctx.fillRect(0, 0, W, H);
    } else if (textAlign === "center") {
      ctx.fillStyle = `rgba(6,6,8,${Math.min(0.78, darkAlpha + 0.08)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // Subtle overall radial edge vignette
    const outerVig = ctx.createRadialGradient(W / 2, H / 2, W * 0.32, W / 2, H / 2, W * 0.78);
    outerVig.addColorStop(0, "rgba(0,0,0,0)");
    outerVig.addColorStop(1, "rgba(0,0,0,0.48)");
    ctx.fillStyle = outerVig;
    ctx.fillRect(0, 0, W, H);

    // 5. Optional cinema film grain
    if (showGrain && grainRef.current) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = grainRef.current;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 6. Optional anamorphic cinema letterbox bars
    const barH = letterbox ? 44 : 0;
    if (barH > 0) {
      ctx.fillStyle = "#040406";
      ctx.fillRect(0, 0, W, barH);
      ctx.fillRect(0, H - barH, W, barH);
    }

    // 7. Subtle 1px studio hairline frame
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 2;
    ctx.strokeRect(18, barH + 18, W - 36, H - barH * 2 - 36);
    ctx.restore();

    // Bottom crisp hairline accent
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, H - 4, W, 4);

    // 8. Top-left refined badge chip
    const cleanBadge = badge.trim().toUpperCase();
    const topSafeY = barH + 46;
    if (showBadge && cleanBadge) {
      ctx.save();
      ctx.font = "800 20px Inter, system-ui, -apple-system, sans-serif";
      const tw = ctx.measureText(cleanBadge).width;
      const pw = Math.max(82, tw + 36);
      const ph = 38;
      const px = textAlign === "center" ? (W - pw) / 2 : 52;

      ctx.fillStyle = accentHex;
      drawRoundedRect(ctx, px, topSafeY, pw, ph, 6);
      ctx.fill();

      const useDark =
        accentHex.toLowerCase() === "#ffffff" ||
        accentHex.toLowerCase() === "#eab308" ||
        accentHex.toLowerCase() === "#d4d4d8";
      ctx.fillStyle = useDark ? "#09090b" : "#ffffff";
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText(cleanBadge, px + pw / 2, topSafeY + ph / 2 + 1);
      ctx.restore();
    }

    // Subtle StreamFlow mark top-right
    ctx.save();
    ctx.font = "700 16px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255,255,255,0.68)";
    ctx.fillText("STREAMFLOW", W - 52, topSafeY + 19);
    ctx.restore();

    // 9. Editorial Typography Block (skipped in "clean" art mode)
    if (textAlign !== "clean") {
      const cleanHeadline = (headline.trim() || initialTitle.trim() || "STREAMFLOW").trim();
      const maxTextW = textAlign === "left" ? 710 : textAlign === "center" ? 1020 : 940;
      const isLong = cleanHeadline.length > 26;
      const isMed = cleanHeadline.length > 15;
      const fontSize = isLong ? 66 : isMed ? 80 : 96;

      ctx.save();
      ctx.font = `900 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
      const lines = wrapLines(ctx, cleanHeadline.toUpperCase(), maxTextW, 3);
      const lineHeight = fontSize * 1.01;
      const totalTitleH = lines.length * lineHeight;

      const cleanEyebrow = eyebrow.trim().toUpperCase();
      const cleanSub = subtitle.trim();
      const blockH =
        (cleanEyebrow ? 34 : 0) +
        totalTitleH +
        (showSubtitle && cleanSub ? 46 : 0);

      let anchorX = 56;
      let topY = (H - blockH) / 2 + 24;
      ctx.textAlign = "left";

      if (textAlign === "center") {
        anchorX = W / 2;
        topY = (H - blockH) / 2 + 26;
        ctx.textAlign = "center";
      } else if (textAlign === "bottom") {
        anchorX = 56;
        topY = H - barH - 52 - blockH;
        ctx.textAlign = "left";
      }

      // Eyebrow metadata strip
      let cursorY = topY;
      if (cleanEyebrow) {
        ctx.save();
        ctx.font = "700 18px Inter, system-ui, sans-serif";
        ctx.fillStyle = "rgba(244,244,245,0.82)";
        ctx.shadowColor = "rgba(0,0,0,0.85)";
        ctx.shadowBlur = 12;
        ctx.fillText(cleanEyebrow, anchorX, cursorY);
        ctx.restore();

        // Thin editorial accent bar under eyebrow
        ctx.fillStyle = accentHex;
        if (textAlign === "center") {
          ctx.fillRect(W / 2 - 28, cursorY + 12, 56, 3);
        } else {
          ctx.fillRect(anchorX, cursorY + 12, 46, 3);
        }
        cursorY += 36;
      }

      // Main Display Title (clean, layered ambient shadow, NO cartoon stroke)
      ctx.font = `900 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
      ctx.textBaseline = "top";
      lines.forEach((line, i) => {
        const ly = cursorY + i * lineHeight;
        ctx.shadowColor = "rgba(0,0,0,0.92)";
        ctx.shadowBlur = 32;
        ctx.shadowOffsetY = 10;
        ctx.fillStyle = "#ffffff";
        ctx.fillText(line, anchorX, ly);

        ctx.shadowColor = "rgba(0,0,0,0.55)";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 3;
        ctx.fillText(line, anchorX, ly);
      });

      // Subtitle
      if (showSubtitle && cleanSub) {
        const subY = cursorY + totalTitleH + 18;
        ctx.font = "500 24px Inter, system-ui, sans-serif";
        ctx.shadowColor = "rgba(0,0,0,0.9)";
        ctx.shadowBlur = 16;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = "rgba(228,228,231,0.92)";
        const subLine = wrapLines(ctx, cleanSub, maxTextW, 1)[0] || cleanSub;
        ctx.fillText(subLine, anchorX, subY);
      }

      ctx.restore();
    }

    // 10. Minimal YouTube-style duration pill (bottom-right)
    const cleanDur = durationLabel.trim();
    if (showDuration && cleanDur) {
      ctx.save();
      ctx.font = "700 20px ui-monospace, SFMono-Regular, Menlo, monospace";
      const dw = ctx.measureText(cleanDur).width;
      const bw = dw + 26;
      const bh = 36;
      const bx = W - bw - 38;
      const by = H - barH - bh - 34;

      ctx.fillStyle = "rgba(8,8,10,0.88)";
      drawRoundedRect(ctx, bx, by, bw, bh, 6);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(cleanDur, bx + bw / 2, by + bh / 2 + 1);
      ctx.restore();
    }
  }, [
    bgImage,
    zoom,
    panX,
    panY,
    contrast,
    saturation,
    darken,
    textAlign,
    style,
    accentHex,
    secondaryHex,
    showGrain,
    letterbox,
    showBadge,
    badge,
    eyebrow,
    headline,
    subtitle,
    showSubtitle,
    durationLabel,
    showDuration,
    initialTitle,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    renderCanvas();
  }, [isOpen, renderCanvas]);

  if (!isOpen) return null;

  const handleStyleSelect = (nextStyle: ThumbStyle) => {
    setStyle(nextStyle);
    const preset = STYLE_OPTIONS.find((s) => s.id === nextStyle);
    if (preset) {
      setAccentHex(preset.accent);
      setSecondaryHex(preset.secondary);
      setContrast(preset.contrast);
      setSaturation(preset.sat);
      setDarken(preset.darken);
      setLetterbox(preset.letterbox);
    }
  };

  const handleGenerateWithAI = async () => {
    const queryTitle = initialTitle.trim();
    if (!queryTitle) {
      setErrorMsg("Primero escribe el título del video, serie o anime.");
      return;
    }

    setIsGenerating(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const token = await auth.currentUser?.getIdToken().catch(() => null);
      if (!token) {
        setErrorMsg("Debes iniciar sesión con tu cuenta de administrador para usar el generador IA.");
        return;
      }

      const res = await fetch(apiUrl("/api/ai/thumbnail"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: queryTitle,
          category: initialCategory,
          type: initialType,
          year: initialYear,
          description: initialDescription,
          episodeNumber: isEpisodeMode ? initialEpisodeNumber : undefined,
          episodeTitle: initialEpisodeTitle || undefined,
          style,
          provider,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
        providersUsed?: string[];
        openaiConfigured?: boolean;
        geminiConfigured?: boolean;
        openaiError?: string | null;
        generatedImageDataUrl?: string | null;
        design?: ThumbnailDesign;
        catalogInfo?: CatalogInfo;
      };

      if (!res.ok) {
        setErrorMsg(data.error || "No se pudo completar la generación con IA.");
        return;
      }

      setGeminiReady(Boolean(data.geminiConfigured));
      setOpenaiReady(Boolean(data.openaiConfigured));
      setProvidersUsed(Array.isArray(data.providersUsed) ? data.providersUsed : []);

      if (data.design) {
        setHeadline(data.design.headline || headline);
        setSubtitle(data.design.subtitle || subtitle);
        setBadge(data.design.badge || badge);
        if (data.design.accentHex) setAccentHex(data.design.accentHex);
        if (data.design.secondaryHex) setSecondaryHex(data.design.secondaryHex);
        setScenePrompt(data.design.scenePrompt || "");
      }

      if (data.catalogInfo) {
        setCatalogInfo(data.catalogInfo);
        const infoParts = [
          initialCategory.toUpperCase(),
          data.catalogInfo.year || initialYear,
          data.catalogInfo.tags?.[0]?.toUpperCase(),
        ].filter(Boolean);
        if (infoParts.length > 0 && !initialEyebrow) {
          setEyebrow(infoParts.join("  ·  "));
        }
        if (data.catalogInfo.durationLabel && !durationLabel) {
          setDurationLabel(data.catalogInfo.durationLabel);
          setShowDuration(true);
        }
      }

      if (data.generatedImageDataUrl) {
        setOpenAiImageUrl(data.generatedImageDataUrl);
        setSelectedBgUrl(data.generatedImageDataUrl);
        setSelectedCandidateIsHttps(false);
        setInfoMsg("Arte original 16:9 generado con OpenAI ChatGPT y maquetado en calidad estudio.");
      } else if (data.catalogInfo?.candidates && data.catalogInfo.candidates.length > 0) {
        const bestLandscape =
          data.catalogInfo.candidates.find((c) => c.aspect === "landscape") ||
          data.catalogInfo.candidates[0];
        if (!selectedBgUrl || selectedBgUrl === initialImageUrl) {
          setSelectedBgUrl(bestLandscape.url);
          setSelectedCandidateIsHttps(bestLandscape.url.startsWith("https://"));
        }
        if (data.openaiError) {
          setInfoMsg(`Arte de catálogo y diseño listos. Aviso de OpenAI: ${data.openaiError}`);
        } else if (!data.openaiConfigured && provider !== "google") {
          setInfoMsg(
            "Diseño listo con Google Gemini y catálogos reales. Para generar imágenes originales con ChatGPT, añade OPENAI_API_KEY en Settings > Secrets."
          );
        } else {
          setInfoMsg(`Arte cargado desde ${data.catalogInfo.sourceLabel} con maquetación editorial.`);
        }
      } else if (data.openaiError) {
        setInfoMsg(`Diseño aplicado. Aviso de OpenAI: ${data.openaiError}`);
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error al conectar con el servidor de miniaturas IA."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleLocalUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Selecciona una imagen válida (JPG, PNG o WebP).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSelectedBgUrl(reader.result);
        setSelectedCandidateIsHttps(false);
        setErrorMsg(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      const slug = (initialTitle || "miniatura")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 48);
      link.download = isEpisodeMode
        ? `${slug}-cap-${initialEpisodeNumber}-hd.png`
        : `${slug}-keyart-hd.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setCopiedOrDownloaded(true);
      setTimeout(() => setCopiedOrDownloaded(false), 2000);
    } catch {
      setErrorMsg("No se pudo exportar la imagen. Elige otra imagen del catálogo o súbela desde tu equipo.");
    }
  };

  const handleApplyMainPoster = () => {
    const canvas = canvasRef.current;
    if (!canvas || !onApplyToPoster) return;
    try {
      const jpegDataUrl = exportCanvasJpegWithinBudget(canvas, 1280, 720, 680_000, 0.86);
      onApplyToPoster(jpegDataUrl);
      onClose();
    } catch {
      setErrorMsg("No se pudo aplicar la miniatura. Prueba con otra imagen base.");
    }
  };

  const handleApplyEpisode = () => {
    const canvas = canvasRef.current;
    if (!canvas || !onApplyToEpisode || !isEpisodeMode || !initialEpisodeNumber) return;
    try {
      const jpegDataUrl = exportCanvasJpegWithinBudget(canvas, 640, 360, 120_000, 0.8);
      onApplyToEpisode(initialEpisodeNumber, jpegDataUrl, {
        title: catalogInfo?.episodeTitle || undefined,
        description: catalogInfo?.synopsis || undefined,
        durationLabel: durationLabel.trim() || catalogInfo?.durationLabel || undefined,
      });
      onClose();
    } catch {
      setErrorMsg("No se pudo aplicar la miniatura al capítulo.");
    }
  };

  const handleUseOriginalBackdropUrl = () => {
    if (!onApplyToBackdropUrl || !selectedCandidateIsHttps || !selectedBgUrl.startsWith("https://")) {
      return;
    }
    onApplyToBackdropUrl(selectedBgUrl);
    onClose();
  };

  const candidates = catalogInfo?.candidates || [];

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Estudio de Miniaturas IA"
    >
      <div className="bg-[#0d0d10] border border-white/12 rounded-3xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-white/10 bg-black/50">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-red-600/15 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
              <Wand2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-white truncate">
                {isEpisodeMode
                  ? `Estudio de Miniaturas · Capítulo #${initialEpisodeNumber}`
                  : "Estudio Editorial de Miniaturas (PC 16:9)"}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {initialTitle || "Sin título"} · {initialCategory}
                {catalogInfo?.sourceLabel ? ` · ${catalogInfo.sourceLabel}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden md:flex items-center gap-1.5 text-[10px] font-bold">
              <span
                className={cn(
                  "px-2.5 py-1 rounded-full border",
                  statusLoading
                    ? "bg-white/5 border-white/10 text-zinc-400"
                    : geminiReady
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-zinc-900 border-white/10 text-zinc-400"
                )}
              >
                Google Gemini: {statusLoading ? "..." : geminiReady ? "Listo" : "Pendiente"}
              </span>
              <span
                className={cn(
                  "px-2.5 py-1 rounded-full border",
                  statusLoading
                    ? "bg-white/5 border-white/10 text-zinc-400"
                    : openaiReady
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-amber-500/10 border-amber-500/30 text-amber-300"
                )}
              >
                ChatGPT / OpenAI: {statusLoading ? "..." : openaiReady ? "Listo" : "Sin clave"}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/16 border border-white/10 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
              aria-label="Cerrar estudio de miniaturas"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 sm:p-6">
          {/* Left: Live 1280x720 Studio Preview & Framing */}
          <div className="lg:col-span-7 space-y-4">
            <div className="relative rounded-2xl overflow-hidden border border-white/12 bg-black aspect-video shadow-2xl">
              <canvas
                ref={canvasRef}
                width={1280}
                height={720}
                className="w-full h-full block object-contain"
              />
              {bgLoading && (
                <div className="absolute inset-0 bg-black/55 backdrop-blur-xs flex items-center justify-center gap-2 text-xs font-bold text-white">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Cargando arte en alta resolución...</span>
                </div>
              )}
              <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[10px] font-bold text-zinc-200 pointer-events-none">
                1280×720 HD · Vista PC (En teléfono se conserva póster vertical)
              </div>
            </div>

            {/* Alerts */}
            {errorMsg && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/12 border border-red-500/30 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-white/6 border border-white/12 text-xs text-zinc-200">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-zinc-300" />
                <div className="space-y-1">
                  <p>{infoMsg}</p>
                  {providersUsed.length > 0 && (
                    <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">
                      Motores usados: {providersUsed.join(" · ")}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Framing & Color Grading Sliders */}
            <div className="p-3.5 rounded-2xl bg-black/60 border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <Move className="w-3.5 h-3.5" />
                  Encuadre y color de estudio
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(105);
                    setPanX(50);
                    setPanY(32);
                    setContrast(112);
                    setSaturation(108);
                  }}
                  className="text-[10px] font-bold text-zinc-400 hover:text-white cursor-pointer"
                >
                  Restablecer
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[10px] font-bold text-zinc-400">
                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Zoom</span>
                    <span className="text-white">{zoom}%</span>
                  </div>
                  <input type="range" min={100} max={180} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full accent-red-500 cursor-pointer" />
                </label>
                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Eje X</span>
                    <span className="text-white">{panX}%</span>
                  </div>
                  <input type="range" min={0} max={100} value={panX} onChange={(e) => setPanX(Number(e.target.value))} className="w-full accent-red-500 cursor-pointer" />
                </label>
                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Eje Y</span>
                    <span className="text-white">{panY}%</span>
                  </div>
                  <input type="range" min={0} max={100} value={panY} onChange={(e) => setPanY(Number(e.target.value))} className="w-full accent-red-500 cursor-pointer" />
                </label>
                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Contraste</span>
                    <span className="text-white">{contrast}%</span>
                  </div>
                  <input type="range" min={85} max={140} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-full accent-red-500 cursor-pointer" />
                </label>
                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Saturación</span>
                    <span className="text-white">{saturation}%</span>
                  </div>
                  <input type="range" min={55} max={145} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} className="w-full accent-red-500 cursor-pointer" />
                </label>
                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span>Sombreo</span>
                    <span className="text-white">{darken}%</span>
                  </div>
                  <input type="range" min={10} max={88} value={darken} onChange={(e) => setDarken(Number(e.target.value))} className="w-full accent-red-500 cursor-pointer" />
                </label>
              </div>
            </div>

            {/* Catalog Info Snapshot */}
            {catalogInfo && (
              <div className="p-3.5 rounded-2xl bg-black/60 border border-white/10 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5" />
                    Catálogo real ({catalogInfo.sourceLabel})
                  </span>
                  {catalogInfo.durationLabel && (
                    <span className="text-[10px] font-bold text-zinc-300 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {catalogInfo.durationLabel}
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-white">
                  {catalogInfo.officialTitle}
                  {catalogInfo.episodeTitle ? ` — ${catalogInfo.episodeTitle}` : ""}
                  {catalogInfo.year ? ` (${catalogInfo.year})` : ""}
                </p>
                {catalogInfo.synopsis && (
                  <p className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
                    {catalogInfo.synopsis}
                  </p>
                )}
              </div>
            )}

            {/* Background Artwork Picker */}
            <div className="space-y-2.5 bg-black/50 p-3.5 rounded-2xl border border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5" />
                  Arte base
                </span>
                <div className="flex items-center gap-2">
                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLocalUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => uploadInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/12 text-[11px] font-bold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" /> Subir propia
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBgUrl("");
                      setSelectedCandidateIsHttps(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 border border-white/10 text-[11px] font-bold text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Fondo limpio
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2 max-h-36 overflow-y-auto custom-scrollbar pr-1">
                {openAiImageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBgUrl(openAiImageUrl);
                      setSelectedCandidateIsHttps(false);
                    }}
                    className={cn(
                      "relative aspect-video rounded-lg overflow-hidden border-2 cursor-pointer",
                      selectedBgUrl === openAiImageUrl ? "border-red-500" : "border-white/15"
                    )}
                    title="Arte generado por OpenAI ChatGPT"
                  >
                    <img src={openAiImageUrl} alt="OpenAI HD" className="w-full h-full object-cover" />
                    <span className="absolute bottom-0 inset-x-0 bg-black/80 text-[9px] font-bold text-emerald-300 px-1 py-0.5 truncate">
                      OpenAI HD
                    </span>
                  </button>
                )}

                {initialImageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBgUrl(initialImageUrl);
                      setSelectedCandidateIsHttps(initialImageUrl.startsWith("https://"));
                    }}
                    className={cn(
                      "relative aspect-video rounded-lg overflow-hidden border-2 cursor-pointer",
                      selectedBgUrl === initialImageUrl ? "border-red-500" : "border-white/15"
                    )}
                    title="Imagen actual"
                  >
                    <img src={buildSafeProxyUrl(initialImageUrl)} alt="Actual" className="w-full h-full object-cover" />
                    <span className="absolute bottom-0 inset-x-0 bg-black/80 text-[9px] font-bold text-zinc-200 px-1 py-0.5 truncate">
                      Actual
                    </span>
                  </button>
                )}

                {candidates.map((cand, idx) => (
                  <button
                    key={`${cand.url}-${idx}`}
                    type="button"
                    onClick={() => {
                      setSelectedBgUrl(cand.url);
                      setSelectedCandidateIsHttps(cand.url.startsWith("https://"));
                    }}
                    className={cn(
                      "relative aspect-video rounded-lg overflow-hidden border-2 cursor-pointer",
                      selectedBgUrl === cand.url ? "border-red-500" : "border-white/12 hover:border-white/40"
                    )}
                    title={`${cand.title} (${cand.source})`}
                  >
                    <img src={buildSafeProxyUrl(cand.thumbnailUrl || cand.url)} alt={cand.title} className="w-full h-full object-cover" />
                    <span className="absolute bottom-0 inset-x-0 bg-black/80 text-[9px] font-bold text-zinc-200 px-1 py-0.5 truncate">
                      {cand.source}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: AI Generator Controls & Editorial Design Editor */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-2xl bg-black border border-white/12 space-y-3">
              <span className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-red-400" />
                Dirección IA (Google + ChatGPT)
              </span>

              <div className="grid grid-cols-1 gap-1.5">
                {PROVIDER_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setProvider(opt.id)}
                    className={cn(
                      "w-full text-left px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between cursor-pointer transition-colors",
                      provider === opt.id
                        ? "bg-white text-black border-white"
                        : "bg-zinc-950 text-zinc-300 border-white/10 hover:border-white/30"
                    )}
                  >
                    <span>{opt.label}</span>
                    {provider === opt.id && <Check className="w-3.5 h-3.5" />}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-zinc-400">Dirección de arte</label>
                <div className="flex flex-wrap gap-1.5">
                  {STYLE_OPTIONS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleStyleSelect(s.id)}
                      className={cn(
                        "px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors",
                        style === s.id
                          ? "bg-red-600 border-red-500 text-white"
                          : "bg-zinc-950 border-white/12 text-zinc-300 hover:text-white"
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleGenerateWithAI()}
                disabled={isGenerating || !initialTitle.trim()}
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-45 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-lg"
              >
                {isGenerating ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Consultando IA y catálogos...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>Generar con IA y Catálogos</span>
                  </>
                )}
              </button>

              {scenePrompt && (
                <details className="text-[10px] text-zinc-400">
                  <summary className="cursor-pointer font-bold hover:text-zinc-200">
                    Ver prompt visual generado
                  </summary>
                  <p className="mt-1.5 p-2 rounded-lg bg-zinc-950 border border-white/8 leading-relaxed">
                    {scenePrompt}
                  </p>
                </details>
              )}
            </div>

            {/* Editorial Typography Controls */}
            <div className="p-4 rounded-2xl bg-black border border-white/12 space-y-3">
              <span className="text-xs font-black uppercase tracking-wider text-zinc-200 flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Tipografía y composición
              </span>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Línea superior (estudio / año / nota)</label>
                <input
                  type="text"
                  value={eyebrow}
                  onChange={(e) => setEyebrow(e.target.value)}
                  maxLength={54}
                  placeholder="ANIME · 2024 · MAPPA"
                  className="w-full bg-zinc-950 border border-white/12 focus:border-white/45 rounded-xl px-3 py-1.5 text-[11px] text-zinc-200 outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Titular principal</label>
                <input
                  type="text"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  maxLength={56}
                  placeholder="Título del video o capítulo"
                  className="w-full bg-zinc-950 border border-white/12 focus:border-white/45 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Subtítulo</label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  maxLength={76}
                  placeholder="Edición cinematográfica HD"
                  className="w-full bg-zinc-950 border border-white/12 focus:border-white/45 rounded-xl px-3 py-2 text-xs text-white outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-zinc-400">Insignia</label>
                  <input
                    type="text"
                    value={badge}
                    onChange={(e) => setBadge(e.target.value)}
                    maxLength={14}
                    placeholder="EP. 01 / HD"
                    className="w-full bg-zinc-950 border border-white/12 focus:border-white/45 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-zinc-400">Duración</label>
                  <input
                    type="text"
                    value={durationLabel}
                    onChange={(e) => setDurationLabel(e.target.value)}
                    maxLength={12}
                    placeholder="24:10"
                    className="w-full bg-zinc-950 border border-white/12 focus:border-white/45 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-zinc-400">Composición</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: "left", label: "Izq." },
                      { id: "bottom", label: "Abajo" },
                      { id: "center", label: "Centro" },
                      { id: "clean", label: "Arte limpio" },
                    ] as const
                  ).map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() => setTextAlign(pos.id)}
                      className={cn(
                        "py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer",
                        textAlign === pos.id
                          ? "bg-white text-black border-white"
                          : "bg-zinc-950 text-zinc-400 border-white/10 hover:text-white"
                      )}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-zinc-400">Color de acento</label>
                <div className="flex items-center gap-2 flex-wrap">
                  {ACCENT_PRESETS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setAccentHex(hex)}
                      style={{ backgroundColor: hex }}
                      className={cn(
                        "w-6 h-6 rounded-full border-2 cursor-pointer transition-transform",
                        accentHex.toLowerCase() === hex.toLowerCase()
                          ? "border-white scale-115"
                          : "border-black/60 opacity-85 hover:opacity-100"
                      )}
                      aria-label={`Color ${hex}`}
                    />
                  ))}
                  <input
                    type="color"
                    value={accentHex}
                    onChange={(e) => setAccentHex(e.target.value)}
                    className="w-7 h-7 rounded bg-transparent border border-white/20 cursor-pointer"
                    title="Color personalizado"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {(
                  [
                    { label: "Insignia", active: showBadge, toggle: () => setShowBadge((v) => !v) },
                    { label: "Subtítulo", active: showSubtitle, toggle: () => setShowSubtitle((v) => !v) },
                    { label: "Duración", active: showDuration, toggle: () => setShowDuration((v) => !v) },
                    { label: "Letterbox cine", active: letterbox, toggle: () => setLetterbox((v) => !v) },
                    { label: "Textura film", active: showGrain, toggle: () => setShowGrain((v) => !v) },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.toggle}
                    className={cn(
                      "px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer",
                      item.active
                        ? "bg-white/15 border-white/35 text-white"
                        : "bg-zinc-950 border-white/10 text-zinc-500"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-6 py-3.5 border-t border-white/10 bg-black/60">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="px-4 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-bold text-white flex items-center gap-2 cursor-pointer"
          >
            {copiedOrDownloaded ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Descargado</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Descargar PNG (1280×720)</span>
              </>
            )}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {!isEpisodeMode && onApplyToBackdropUrl && selectedCandidateIsHttps && (
              <button
                type="button"
                onClick={handleUseOriginalBackdropUrl}
                className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-bold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Usar enlace 16:9 directo</span>
              </button>
            )}

            {isEpisodeMode && onApplyToEpisode ? (
              <button
                type="button"
                onClick={handleApplyEpisode}
                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white flex items-center gap-2 cursor-pointer shadow-lg"
              >
                <Check className="w-4 h-4" />
                <span>Aplicar al Capítulo #{initialEpisodeNumber}</span>
              </button>
            ) : (
              onApplyToPoster && (
                <button
                  type="button"
                  onClick={handleApplyMainPoster}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white flex items-center gap-2 cursor-pointer shadow-lg"
                >
                  <Check className="w-4 h-4" />
                  <span>Usar como Portada 16:9</span>
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
