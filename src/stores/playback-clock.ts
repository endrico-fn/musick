import type { PlaybackStatus } from "@/api/types";

interface ClockState {
  status: PlaybackStatus;
  durationMs: number;
}

export interface ProgressClockState extends ClockState {
  positionMs: number;
  positionUpdatedAt: number;
}

export interface AudioClockState extends ClockState {
  audioPositionMs: number;
  audioPositionUpdatedAt: number;
}

export function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export function getInterpolatedPositionMs(state: ProgressClockState): number {
  return interpolatePosition(state, state.positionMs, state.positionUpdatedAt);
}

/**
 * Lyric clock. Uses mpv's `audio-pts` so word/line onsets line up with what the
 * listener actually hears, not with the decoder's `time-pos`.
 */
export function getInterpolatedAudioPositionMs(state: AudioClockState): number {
  return interpolatePosition(state, state.audioPositionMs, state.audioPositionUpdatedAt);
}

/** Events arrive every 125 ms; cap extrapolation so a stalled pump freezes instead of drifting. */
const MAX_INTERPOLATION_MS = 400;

function interpolatePosition(
  state: Pick<ClockState, "status" | "durationMs">,
  baseMs: number,
  updatedAt: number,
): number {
  if (state.status.kind !== "playing") {
    return baseMs;
  }
  const elapsed = Math.max(0, nowMs() - updatedAt);
  const interpolated = baseMs + Math.min(elapsed, MAX_INTERPOLATION_MS);
  return state.durationMs > 0 ? Math.min(interpolated, state.durationMs) : interpolated;
}
