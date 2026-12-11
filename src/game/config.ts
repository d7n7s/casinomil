/**
 * All gameplay tuning in one place. Change numbers here before touching game code; tests read
 * the same values so rule changes stay covered.
 */
export const DEFAULT_CONFIG = {
  match: {
    /** Everyone starts with this many virtual dollars. */
    startBalance: 1_000,
    /** First player to reach this balance wins the match. */
    target: 1_000_000,
    minBet: 1,
    /** Courtesy bonus when the player is broke. */
    courtesy: 100,
    courtesyCooldown: 45,
  },
  player: {
    radius: 0.38,
    halfHeight: 0.52,
    walkSpeed: 5.0,
    sprintSpeed: 8.0,
    acceleration: 46,
    turnSpeed: 13,
    gravity: -30,
  },
  camera: {
    distance: 4.8,
    height: 1.55,
    minPitch: -0.2,
    maxPitch: 0.95,
    follow: 11,
    fov: 62,
  },
  bots: {
    min: 2,
    max: 7,
    /** Seconds between simulated bot bets (min, max). */
    playEvery: [6, 14] as [number, number],
    /** Fraction of their balance a bot stakes per simulated round (min, max). */
    stake: [0.01, 0.05] as [number, number],
  },
  poker: {
    smallBlind: 5,
    bigBlind: 10,
    /** Equal hand stack per seat keeps the pot simple (no side pots). */
    handStack: 500,
  },
  slots: {
    maxBet: 200,
  },
  crash: {
    houseEdge: 0.03,
    /** Multiplier growth rate per second. */
    growth: 0.22,
    maxBet: 500,
  },
  wheel: {
    maxBet: 500,
  },
  roulette: {
    maxBet: 500,
  },
  blackjack: {
    maxBet: 1_000,
    decks: 6,
  },
  baccarat: {
    maxBet: 1_000,
    decks: 8,
  },
  craps: {
    maxBet: 1_000,
  },
} as const

// Gameplay always reads active values here. Source defaults remain immutable for
// Tweak Reset and Save with Manus; Apply never writes source or local storage.
type MutableConfig<T> = { -readonly [K in keyof T]: T[K] extends readonly (infer U)[] ? U[] : T[K] extends number ? number : T[K] extends object ? MutableConfig<T[K]> : T[K] }
export const CONFIG: MutableConfig<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
