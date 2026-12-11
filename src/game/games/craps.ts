/** Pass-line craps: come-out roll, point phase, win/lose resolution. */
export type CrapsOutcome = 'win' | 'lose' | 'continue' | null

export type CrapsState = {
  point: number | null
  dice: [number, number]
  total: number
  outcome: CrapsOutcome
  rolls: number
  /** Total returned multiplier for a pass-line bet on this roll (2 win, 1 push, 0 lose). */
  multiplier: number
}

export function newCraps(): CrapsState {
  return { point: null, dice: [1, 1], total: 2, outcome: null, rolls: 0, multiplier: 0 }
}

export function rollDice(rng: () => number = Math.random): [number, number] {
  return [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)]
}

export function rollCraps(state: CrapsState, rng: () => number = Math.random): CrapsState {
  const dice = rollDice(rng)
  const total = dice[0] + dice[1]
  const rolls = state.rolls + 1
  if (state.point === null) {
    if (total === 7 || total === 11) return { point: null, dice, total, outcome: 'win', rolls, multiplier: 2 }
    if (total === 2 || total === 3 || total === 12) return { point: null, dice, total, outcome: 'lose', rolls, multiplier: 0 }
    return { point: total, dice, total, outcome: 'continue', rolls, multiplier: 1 }
  }
  if (total === state.point) return { point: null, dice, total, outcome: 'win', rolls, multiplier: 2 }
  if (total === 7) return { point: null, dice, total, outcome: 'lose', rolls, multiplier: 0 }
  return { ...state, dice, total, outcome: 'continue', rolls, multiplier: 1 }
}
