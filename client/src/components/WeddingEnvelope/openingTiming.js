export const PARTING_START_MS = 3750;
export const WRAP_CLEAR_MS = 5420;
export const OPENING_CLIMAX_MS = 6000;
export const NAMES_CREST_DELAY_MS = OPENING_CLIMAX_MS - WRAP_CLEAR_MS;
const OPENING_AUDIO_GRACE_MS = 2000;
const REDUCED_OPENING_AUDIO_GRACE_MS = 1500;

export function openingRevealDeadlineMs(reducedMotion) {
  return reducedMotion ? REDUCED_OPENING_AUDIO_GRACE_MS : WRAP_CLEAR_MS + OPENING_AUDIO_GRACE_MS;
}

export function getOpeningCatchUpTime({ elapsedMs, seconds, startSec, climaxSec }) {
  if (climaxSec === null || elapsedMs >= WRAP_CLEAR_MS + OPENING_AUDIO_GRACE_MS) return null;

  const projectedSec = startSec + elapsedMs / 1000;
  if (projectedSec - seconds < 1.5) return null;

  // Keep a short musical lead-in even if the file loads near the end of the animation.
  const target = Math.min(projectedSec, climaxSec - 0.95);
  return target - seconds >= 0.3 ? target : null;
}

export function shouldRevealNames({ elapsedMs, reducedMotion, playback }) {
  const minDelay = reducedMotion ? 0 : WRAP_CLEAR_MS;
  if (elapsedMs < minDelay) return false;

  if (elapsedMs >= openingRevealDeadlineMs(reducedMotion) || playback.status === 'failed') return true;

  const cueLeadSec = reducedMotion ? 0 : NAMES_CREST_DELAY_MS / 1000;
  return playback.status === 'playing' &&
    Number.isFinite(playback.seconds) && Number.isFinite(playback.climaxSec) &&
    playback.seconds >= playback.climaxSec - cueLeadSec;
}

export function smoothProgress(elapsed, start, end) {
  const p = Math.max(0, Math.min(1, (elapsed - start) / (end - start)));
  return p * p * (3 - 2 * p);
}

// Ribbon and wrap meet at the same two points throughout their release.
export function partingProgress(elapsed) {
  return smoothProgress(elapsed, PARTING_START_MS, 5070);
}
