import { CONFIG } from '../config'

/**
 * Crash: the multiplier grows until a hidden crash point. The crash point distribution has
 * P(point >= m) = (1 - houseEdge) / m, so cashing out at m returns m with expected value 1 - edge.
 */
export function crashPoint(rng: () => number = Math.random, houseEdge = CONFIG.crash.houseEdge): number {
  const u = rng()
  const raw = (1 - houseEdge) / Math.max(1e-9, 1 - u)
  return Math.max(1, Math.floor(raw * 100) / 100)
}

/** Exponential multiplier curve, 1.00 at t=0. */
export function multiplierAt(elapsed: number, growth = CONFIG.crash.growth): number {
  return Math.max(1, Math.floor(Math.exp(growth * Math.max(0, elapsed)) * 100) / 100)
}

/** Seconds until the curve reaches `point`. */
export function timeToReach(point: number, growth = CONFIG.crash.growth): number {
  return Math.log(Math.max(1, point)) / growth
}
