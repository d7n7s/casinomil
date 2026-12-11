export const SLOT_SYMBOLS = ['cherry', 'lemon', 'bell', 'star', 'seven', 'diamond'] as const
export type SlotSymbol = (typeof SLOT_SYMBOLS)[number]

/** Weights out of 100; rarer symbols pay more. */
export const SLOT_WEIGHTS: Record<SlotSymbol, number> = { cherry: 30, lemon: 25, bell: 18, star: 13, seven: 9, diamond: 5 }

export const SLOT_LABELS: Record<SlotSymbol, string> = {
  cherry: '🍒',
  lemon: '🍋',
  bell: '🔔',
  star: '⭐',
  seven: '7',
  diamond: '💎',
}

/** Three-of-a-kind multipliers. */
export const TRIPLE_PAY: Record<SlotSymbol, number> = { cherry: 3, lemon: 4, bell: 6, star: 10, seven: 20, diamond: 50 }

/** Exactly-two-of-a-kind multipliers. */
export const PAIR_PAY: Record<SlotSymbol, number> = { cherry: 1, lemon: 1, bell: 1.5, star: 2, seven: 3, diamond: 5 }

export function randomSymbol(rng: () => number = Math.random): SlotSymbol {
  const total = Object.values(SLOT_WEIGHTS).reduce((a, b) => a + b, 0)
  let roll = rng() * total
  for (const s of SLOT_SYMBOLS) {
    roll -= SLOT_WEIGHTS[s]
    if (roll < 0) return s
  }
  return SLOT_SYMBOLS[SLOT_SYMBOLS.length - 1]
}

export function spinSlots(rng: () => number = Math.random): [SlotSymbol, SlotSymbol, SlotSymbol] {
  return [randomSymbol(rng), randomSymbol(rng), randomSymbol(rng)]
}

/** Total returned multiplier (0 loss, 1 push, >1 win). */
export function slotsPayout(reels: readonly SlotSymbol[]): { multiplier: number; label: string; jackpot: boolean } {
  const [a, b, c] = reels
  if (a === b && b === c) {
    const multiplier = TRIPLE_PAY[a]
    return { multiplier, label: `Três ${a === 'diamond' ? 'diamantes' : a === 'seven' ? 'setes' : 'iguais'}!`, jackpot: a === 'diamond' }
  }
  if (a === b || b === c || a === c) {
    const sym = a === b ? a : b === c ? b : a
    return { multiplier: PAIR_PAY[sym], label: `Par de ${sym === 'seven' ? 'setes' : 'símbolos'}`, jackpot: false }
  }
  return { multiplier: 0, label: 'Sem combinação', jackpot: false }
}
