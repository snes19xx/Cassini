// Frame time aligned to the display refresh.

let nowMs: number | null = null;

/** Stores the requestAnimationFrame timestamp of the current frame. */
export function beginFrame(timestampMs: number): void {
  nowMs = timestampMs;
}

/** Start of the current frame on the performance.now() timeline. */
export function frameNowMs(): number {
  return nowMs ?? performance.now();
}

interface DeltaClock {
  oldTime: number;
  elapsedTime: number;
}

/** Seconds since the last frame, and 0 on a repeat call within a frame. */
export function stepClock(clock: DeltaClock): number {
  const now = frameNowMs();
  const delta = Math.max(0, (now - clock.oldTime) / 1000);
  clock.oldTime = now;
  clock.elapsedTime += delta;
  return delta;
}

/** Converts an easing factor tuned at 60 fps to a frame of `delta` seconds. */
export function perFrame(factorAt60: number, delta: number): number {
  return 1 - Math.pow(1 - factorAt60, delta * 60);
}
