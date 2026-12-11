/** European single-zero roulette: wheel order, colours, bet types and payouts. */
export type RouletteBet =
  | { kind: 'straight'; number: number }
  | { kind: 'red' | 'black' | 'odd' | 'even' | 'low' | 'high' }
  | { kind: 'dozen'; index: 1 | 2 | 3 }
  | { kind: 'column'; index: 1 | 2 | 3 }

export const WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
] as const

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36])

export function rouletteColor(n: number): 'red' | 'black' | 'green' {
  if (n === 0) return 'green'
  return RED.has(n) ? 'red' : 'black'
}

export function spinRoulette(rng: () => number = Math.random): number {
  return Math.floor(rng() * 37)
}

export function betLabel(bet: RouletteBet): string {
  switch (bet.kind) {
    case 'straight': return `Pleno ${bet.number}`
    case 'red': return 'Vermelho'
    case 'black': return 'Preto'
    case 'odd': return 'Ímpar'
    case 'even': return 'Par'
    case 'low': return 'Baixos (1–18)'
    case 'high': return 'Altos (19–36)'
    case 'dozen': return `${bet.index}.ª dúzia`
    case 'column': return `${bet.index}.ª coluna`
  }
}

/** Total returned multiplier for the winning number: 0 loss, 36 straight, 3 dozen/column, 2 even money. */
export function roulettePayout(bet: RouletteBet, result: number): number {
  if (result === 0) return bet.kind === 'straight' && bet.number === 0 ? 36 : 0
  switch (bet.kind) {
    case 'straight': return bet.number === result ? 36 : 0
    case 'red': return rouletteColor(result) === 'red' ? 2 : 0
    case 'black': return rouletteColor(result) === 'black' ? 2 : 0
    case 'odd': return result % 2 === 1 ? 2 : 0
    case 'even': return result % 2 === 0 ? 2 : 0
    case 'low': return result <= 18 ? 2 : 0
    case 'high': return result >= 19 ? 2 : 0
    case 'dozen': return Math.ceil(result / 12) === bet.index ? 3 : 0
    case 'column': return ((result - 1) % 3) + 1 === bet.index ? 3 : 0
  }
}
