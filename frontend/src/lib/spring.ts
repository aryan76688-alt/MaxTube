export interface SpringState {
  x: number;
  v: number;
}

export function createSpring(initial = 0): SpringState {
  return { x: initial, v: 0 };
}

/**
 * Sub-stepped damped harmonic oscillator (`k=220, d=22` default).
 * Sub-stepping at <= 8ms keeps spring behavior identical across 30/60/120/144Hz displays.
 */
export function stepSpring(
  state: SpringState,
  target: number,
  dt: number,
  k = 220,
  d = 22
): SpringState {
  const safeDt = Math.min(Math.max(dt, 0), 0.1);
  if (safeDt === 0) {
    return state;
  }

  const steps = Math.max(1, Math.ceil(safeDt / 0.008));
  const h = safeDt / steps;

  for (let i = 0; i < steps; i++) {
    const force = k * (target - state.x) - d * state.v;
    state.v += force * h;
    state.x += state.v * h;
  }

  return state;
}

export function isSpringSettled(
  state: SpringState,
  target: number,
  epsilon = 0.0005
): boolean {
  return Math.abs(target - state.x) < epsilon && Math.abs(state.v) < epsilon;
}
