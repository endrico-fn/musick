import type { AudioStreamInfo } from "@/api/types";

export function formatSeconds(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return "0:00";
  }
  const rounded = Math.floor(totalSeconds);
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  const padSecs = secs.toString().padStart(2, "0");
  if (hrs > 0) {
    const padMins = mins.toString().padStart(2, "0");
    return `${hrs}:${padMins}:${padSecs}`;
  }
  return `${mins}:${padSecs}`;
}

export function formatMs(ms: number): string {
  return formatSeconds(ms / 1000);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function formatStreamBadge(info: AudioStreamInfo): string | null {
  const parts: string[] = [];
  if (info.codec) {
    parts.push(info.codec.toUpperCase());
  }
  if (info.sample_rate_hz && info.sample_rate_hz > 0) {
    const khz = info.sample_rate_hz / 1000;
    parts.push(`${Number.isInteger(khz) ? khz.toFixed(0) : khz.toFixed(1)} kHz`);
  }
  if (info.bitrate_kbps && info.bitrate_kbps > 0) {
    parts.push(`${info.bitrate_kbps} kbps`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function formatCompactStreamBadge(info: AudioStreamInfo): string | null {
  const parts: string[] = [];
  if (info.codec) {
    parts.push(info.codec.toUpperCase());
  }
  if (info.bitrate_kbps && info.bitrate_kbps > 0) {
    parts.push(`${info.bitrate_kbps}k`);
  } else if (info.sample_rate_hz && info.sample_rate_hz > 0) {
    const khz = info.sample_rate_hz / 1000;
    parts.push(`${Number.isInteger(khz) ? khz.toFixed(0) : khz.toFixed(1)}kHz`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function formatTrackCount(count: number): string {
  return count === 1 ? "1 track" : `${count} tracks`;
}

/**
 * Strips redundant trailing "plays" / "views" wording for tabular `PLAYS` columns
 * where the column header already communicates the unit (e.g. "665M plays" -> "665M").
 */
export function formatCompactPlayCount(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.replace(/\s+(?:plays?|views?)\b/i, "").trim();
}
