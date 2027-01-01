import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { evaluateOfflineEligibility } from "../src/lib/offlineLibrary.ts";
import { getActiveSubtitleCue, parseSubtitles } from "../src/lib/subtitles.ts";
import { computeTargetPlaybackTime } from "../src/lib/watchParty.ts";
import { buildReviewId, calculateRatingStats } from "../src/lib/reviews.ts";
import { classifyHistoryGroup } from "../src/lib/history.ts";
import { CURSOR_THEMES } from "../src/lib/cursorPref.ts";
import { APP_BUILD, APP_VERSION } from "../src/lib/appVersion.ts";
import type { ContentReview } from "../src/types.ts";

describe("Offline Library eligibility policy", () => {
  it("allows direct authorized MP4/MP3/WebM media URLs", () => {
    assert.equal(
      evaluateOfflineEligibility("https://cdn.example.org/videos/trailer.mp4").allowed,
      true
    );
    assert.equal(
      evaluateOfflineEligibility("https://cdn.example.org/audio/track.mp3").allowed,
      true
    );
  });

  it("blocks embeds, iframes, HLS manifests, and streaming hosts", () => {
    assert.equal(
      evaluateOfflineEligibility("https://www.youtube.com/embed/dQw4w9WgXcQ").allowed,
      false
    );
    assert.equal(
      evaluateOfflineEligibility("https://cdn.example.org/stream/master.m3u8").allowed,
      false
    );
    assert.equal(
      evaluateOfflineEligibility("https://player.vimeo.com/video/12345").allowed,
      false
    );
    assert.equal(evaluateOfflineEligibility("javascript:alert(1)").allowed, false);
    assert.equal(evaluateOfflineEligibility("").allowed, false);
  });
});

describe("Subtitles parser & sync offset (XSS-safe)", () => {
  it("parses WebVTT and strips script/HTML tags safely", () => {
    const vtt = [
      "WEBVTT",
      "",
      "00:00:01.000 --> 00:00:04.000",
      "<i>Hola</i> <script>alert(1)</script>mundo",
      "",
      "00:00:05.000 --> 00:00:08.000",
      "Segunda linea",
    ].join("\n");

    const cues = parseSubtitles(vtt);
    assert.equal(cues.length, 2);
    assert.equal(cues[0].text.includes("<script>"), false);
    assert.equal(cues[0].text.includes("<i>"), false);
    assert.ok(cues[0].text.includes("Hola"));

    assert.equal(getActiveSubtitleCue(cues, 2.0, 0)?.text, cues[0].text);
    // Offset -1.0s delays subtitle check by shifting target = t - (-1) = 5.2s
    assert.equal(getActiveSubtitleCue(cues, 4.2, -1.0)?.text, "Segunda linea");
  });

  it("parses SRT timestamps accurately", () => {
    const srt = [
      "1",
      "00:01:00,500 --> 00:01:03,000",
      "Linea SRT",
    ].join("\n");
    const cues = parseSubtitles(srt);
    assert.equal(cues.length, 1);
    assert.equal(cues[0].start, 60.5);
    assert.equal(cues[0].end, 63);
    assert.equal(getActiveSubtitleCue(cues, 61, 0)?.text, "Linea SRT");
  });
});

describe("Watch Party sync compensation", () => {
  it("advances playback position while playing and freezes when paused", () => {
    const t0 = 1_700_000_000_000;
    const playingTime = computeTargetPlaybackTime(
      { isPlaying: true, playbackTime: 100, playbackUpdatedAtMs: t0 },
      t0 + 4_500
    );
    assert.equal(playingTime, 104.5);

    const pausedTime = computeTargetPlaybackTime(
      { isPlaying: false, playbackTime: 100, playbackUpdatedAtMs: t0 },
      t0 + 30_000
    );
    assert.equal(pausedTime, 100);
  });

  it("guards against extreme clock skew (> 6h)", () => {
    const t0 = 1_700_000_000_000;
    const skewed = computeTargetPlaybackTime(
      { isPlaying: true, playbackTime: 50, playbackUpdatedAtMs: t0 },
      t0 + 10 * 3600 * 1000
    );
    assert.equal(skewed, 50);
  });
});

describe("Reviews & History helpers", () => {
  it("builds deterministic unique review IDs per contentId + uid", () => {
    assert.equal(buildReviewId("mov-1", "uid-9"), "mov-1_uid-9");
  });

  it("computes rating average and distribution excluding hidden reviews", () => {
    const sample = [
      { id: "1", rating: 5, hidden: false },
      { id: "2", rating: 3, hidden: false },
      { id: "3", rating: 1, hidden: true },
    ] as ContentReview[];
    const stats = calculateRatingStats(sample);
    assert.equal(stats.count, 2);
    assert.equal(stats.average, 4);
    assert.equal(stats.distribution[5], 1);
    assert.equal(stats.distribution[3], 1);
    assert.equal(stats.distribution[1], 0);
  });

  it("classifies history entries into Spanish catalog groups", () => {
    assert.equal(classifyHistoryGroup({ type: "music", category: "Música" }), "Música");
    assert.equal(classifyHistoryGroup({ type: "series", category: "Anime" }), "Anime");
    assert.equal(classifyHistoryGroup({ type: "series", category: "Doramas" }), "Doramas");
    assert.equal(classifyHistoryGroup({ type: "series", category: "Series" }), "Series");
    assert.equal(classifyHistoryGroup({ type: "movie", category: "Movies" }), "Películas");
  });
});

describe("Static security rules invariants", () => {
  it("firestore.rules enforces default deny, Custom Claims priority, suspension & owner-only checks", () => {
    const rules = fs.readFileSync(path.resolve("firestore.rules"), "utf8");
    assert.ok(rules.includes("match /{document=**}"), "Must define default catch-all rule");
    assert.ok(rules.includes("allow read, write: if false;"), "Catch-all must deny by default");
    assert.ok(rules.includes("request.auth.token"), "Must inspect Firebase Auth Custom Claims");
    assert.ok(rules.includes("isNotSuspended()"), "Must enforce account suspension checks");
    assert.ok(rules.includes("isOwnReactionMapUpdate()"), "Must enforce owner-only reactions");
    assert.ok(rules.includes("isOwnLikeToggle()"), "Must enforce owner-only likes");
    assert.ok(!/allow\s+write\s*:\s*if\s+true\s*;/.test(rules), "No open write rules allowed");
    assert.ok(!/allow\s+read,\s*write\s*:\s*if\s+true\s*;/.test(rules), "No open read/write allowed");
  });

  it("storage.rules exists, defaults to deny, and enforces auth + size limits", () => {
    const rules = fs.readFileSync(path.resolve("storage.rules"), "utf8");
    assert.ok(rules.includes("allow read, write: if false;"));
    assert.ok(rules.includes("request.auth != null"));
    assert.ok(rules.includes("request.resource.size"));
  });
});

describe("Custom cursor themes & v27.05 release metadata", () => {
  it("defines 22 unique themed cursors with burst palettes and sound keys", () => {
    assert.ok(CURSOR_THEMES.length >= 22);
    const ids = new Set(CURSOR_THEMES.map((t) => t.id));
    assert.equal(ids.size, CURSOR_THEMES.length);
    for (const theme of CURSOR_THEMES) {
      assert.ok(theme.label.length > 0);
      assert.ok(theme.burstColors.length >= 2);
      assert.ok(theme.sound.length > 0);
    }
  });

  it("matches APP_VERSION 27.05 across version.json and configure-android.mjs", () => {
    assert.equal(APP_VERSION, "27.05");
    assert.equal(APP_BUILD, 2705);
    const versionJson = JSON.parse(fs.readFileSync(path.resolve("public/version.json"), "utf8"));
    assert.equal(versionJson.version, "27.05");
    assert.equal(versionJson.build, 2705);
    const androidCfg = fs.readFileSync(path.resolve("scripts/configure-android.mjs"), "utf8");
    assert.ok(androidCfg.includes("versionCode 2705"));
    assert.ok(androidCfg.includes('versionName "27.05"'));
    assert.ok(androidCfg.includes("android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK"));
  });
});
