/** "Roda da Fortuna" game show: 24 segments, one x15 jackpot, about 94% RTP. */
export type WheelSegment = { multiplier: number; color: string }

const GOLD = '#d4af37'
const RED = '#c3283c'
const BLUE = '#2e66d8'
const GREEN = '#1f9b56'
const DARK = '#24263a'
const PURPLE = '#7c3fd4'

export const WHEEL_SEGMENTS: readonly WheelSegment[] = Array.from({ length: 24 }, (_, i) => {
  if (i === 0) return { multiplier: 15, color: GOLD }
  if (i === 2 || i === 6 || i === 12) return { multiplier: 0.5, color: BLUE }
  if (i === 3 || i === 14) return { multiplier: 1, color: GREEN }
  if (i === 8 || i === 18) return { multiplier: 2, color: RED }
  return { multiplier: 0, color: i % 2 === 0 ? DARK : PURPLE }
})

export const WHEEL_LABELS: Record<string, string> = { '0': 'Perde', '0.5': 'x0,5', '1': 'x1', '2': 'x2', '15': 'JACKPOT x15' }

export function spinWheel(rng: () => number = Math.random): number {
  return Math.floor(rng() * WHEEL_SEGMENTS.length)
}

export function wheelMultiplier(index: number): number {
  return WHEEL_SEGMENTS[index]?.multiplier ?? 0
}
