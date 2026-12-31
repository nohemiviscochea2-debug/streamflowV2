export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

function parseTimestamp(raw: string): number {
  const cleaned = raw.trim().replace(",", ".");
  const parts = cleaned.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function sanitizeCueText(input: string): string {
  // Strip any HTML/script tags safely so subtitles always render as plain text
  return input
    .replace(/<[^>]*>/g, "")
    .replace(/\r/g, "")
    .trim()
    .slice(0, 320);
}

/**
 * Parses authorized WebVTT (.vtt) or SubRip (.srt) subtitles into safe plain-text cues.
 */
export function parseSubtitles(rawContent: string): SubtitleCue[] {
  if (!rawContent || typeof rawContent !== "string") return [];
  const normalized = rawContent.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0].startsWith("WEBVTT") || lines[0].startsWith("NOTE")) continue;

    let timeLineIdx = 0;
    if (!lines[0].includes("-->") && lines.length > 1 && lines[1].includes("-->")) {
      timeLineIdx = 1;
    }
    const timeLine = lines[timeLineIdx];
    if (!timeLine || !timeLine.includes("-->")) continue;

    const [startRaw, endAndSettings] = timeLine.split("-->");
    const endRaw = (endAndSettings || "").trim().split(/\s+/)[0] || "";
    const start = parseTimestamp(startRaw);
    const end = parseTimestamp(endRaw);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;

    const text = sanitizeCueText(lines.slice(timeLineIdx + 1).join("\n"));
    if (!text) continue;
    cues.push({ start, end, text });
    if (cues.length >= 4000) break;
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function getActiveSubtitleCue(
  cues: SubtitleCue[],
  currentTimeSec: number,
  offsetSec = 0
): SubtitleCue | null {
  if (!cues.length) return null;
  const target = currentTimeSec - offsetSec;
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (target >= cue.start && target <= cue.end) {
      return cue;
    }
    if (cue.start > target) break;
  }
  return null;
}
