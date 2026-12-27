// Interpolation shared by the descent path and its camera.

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export function smoothstep(lo: number, hi: number, v: number): number {
  const k = clamp01((v - lo) / (hi - lo));
  return k * k * (3 - 2 * k);
}

/** Fritsch-Carlson monotone cubic through (xs, ys), clamped at both ends. */
export function monotoneCubic(
  xs: readonly number[],
  ys: readonly number[],
): (x: number) => number {
  const n = xs.length;
  const h: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(xs[i + 1]! - xs[i]!);
    d.push((ys[i + 1]! - ys[i]!) / h[i]!);
  }
  const m: number[] = [d[0]!];
  for (let i = 1; i < n - 1; i++) {
    const a = d[i - 1]!;
    const b = d[i]!;
    const w0 = 2 * h[i]! + h[i - 1]!;
    const w1 = h[i]! + 2 * h[i - 1]!;
    m.push(a * b <= 0 ? 0 : (w0 + w1) / (w0 / a + w1 / b));
  }
  m.push(d[n - 2]!);

  return (x) => {
    if (x <= xs[0]!) return ys[0]!;
    if (x >= xs[n - 1]!) return ys[n - 1]!;
    let i = 0;
    while (x > xs[i + 1]!) i++;
    const k = (x - xs[i]!) / h[i]!;
    const k2 = k * k;
    const k3 = k2 * k;
    return (
      (2 * k3 - 3 * k2 + 1) * ys[i]! +
      (k3 - 2 * k2 + k) * h[i]! * m[i]! +
      (3 * k2 - 2 * k3) * ys[i + 1]! +
      (k3 - k2) * h[i]! * m[i + 1]!
    );
  };
}
