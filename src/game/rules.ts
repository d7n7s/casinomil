import { CONFIG } from './config'

/**
 * Pure casino economy: chip denominations, money formatting, player records and settlement.
 * No three.js, no DOM — the scene reports bets and reads the resulting state, and unit tests
 * cover every rule here.
 */
export type ChipValue = 1 | 5 | 10 | 25 | 100 | 500 | 1000

export type Chip = { value: ChipValue; name: string; color: string; edge: string; text: string }

export const CHIPS: readonly Chip[] = [
  { value: 1, name: 'Branca', color: '#f2f1ec', edge: '#b9b7ae', text: '#2a2a2a' },
  { value: 5, name: 'Vermelha', color: '#cf2b3f', edge: '#841226', text: '#ffffff' },
  { value: 10, name: 'Azul', color: '#2e66d8', edge: '#173f96', text: '#ffffff' },
  { value: 25, name: 'Verde', color: '#1f9b56', edge: '#0d6234', text: '#ffffff' },
  { value: 100, name: 'Preta', color: '#24262e', edge: '#0a0b0f', text: '#ffffff' },
  { value: 500, name: 'Roxa', color: '#7c3fd4', edge: '#4a1f8f', text: '#ffffff' },
  { value: 1000, name: 'Laranja', color: '#ef8a1c', edge: '#a95a05', text: '#ffffff' },
]

export const CHIP_VALUES: readonly ChipValue[] = CHIPS.map(c => c.value)

export function chipOf(value: ChipValue): Chip {
  return CHIPS.find(c => c.value === value) ?? CHIPS[0]
}

/** Money in dollars: `$1.234` (European thousands dot). */
export function formatMoney(amount: number): string {
  const whole = Math.max(0, Math.round(amount))
  return `$${whole.toLocaleString('pt-PT').replace(/\u00a0/g, '.')}`
}

/** Short form for tight HUD slots: `$1,25 M`, `$12,4 mil`. */
export function formatMoneyShort(amount: number): string {
  const v = Math.max(0, Math.round(amount))
  if (v >= 1_000_000) return `$${(v / 1_000_000).toLocaleString('pt-PT', { maximumFractionDigits: 2 }).replace(/\u00a0/g, '.')} M`
  if (v >= 10_000) return `$${(v / 1_000).toLocaleString('pt-PT', { maximumFractionDigits: 1 }).replace(/\u00a0/g, '.')} mil`
  return formatMoney(v)
}

/** Greedy chip breakdown for a bet, largest first (3D stacks and bet read-outs). */
export function chipsFor(amount: number): ChipValue[] {
  let left = Math.max(0, Math.floor(amount))
  const out: ChipValue[] = []
  for (const value of [...CHIP_VALUES].sort((a, b) => b - a)) {
    while (left >= value && out.length < 24) {
      out.push(value)
      left -= value
    }
  }
  return out
}

export type CasinoPlayer = {
  id: string
  name: string
  balance: number
  biggestWin: number
  isBot: boolean
  color: number
}

export function createPlayer(id: string, name: string, balance = CONFIG.match.startBalance, isBot = false, color = 0): CasinoPlayer {
  return { id, name: name.slice(0, 18), balance, biggestWin: 0, isBot, color }
}

/** Ranking: balance first, then biggest win, then name for a stable order. */
export function rankPlayers(players: readonly CasinoPlayer[]): CasinoPlayer[] {
  return [...players].sort((a, b) => b.balance - a.balance || b.biggestWin - a.biggestWin || a.name.localeCompare(b.name, 'pt-PT'))
}

export function winnerOf(players: readonly CasinoPlayer[], target = CONFIG.match.target): CasinoPlayer | null {
  return players.find(p => p.balance >= target) ?? null
}

/** Clamp a requested stake to the balance and the table maximum. */
export function clampBet(requested: number, balance: number, max: number): number {
  return Math.max(0, Math.min(Math.floor(requested), Math.floor(balance), max))
}

/**
 * Settle one bet: the stake is deducted when placed (`debit`), then a payout multiplier is
 * returned (0 = loss, 1 = push, >1 = win). `settle` applies the payout and records the biggest
 * win, which is the profit above the stake.
 */
export function debit(player: CasinoPlayer, bet: number): CasinoPlayer {
  return { ...player, balance: player.balance - bet }
}

export function settle(player: CasinoPlayer, bet: number, multiplier: number): CasinoPlayer {
  const payout = Math.round(bet * multiplier)
  const profit = payout - bet
  return {
    ...player,
    balance: player.balance + payout,
    biggestWin: Math.max(player.biggestWin, profit > 0 ? profit : 0),
  }
}

/** Progress toward the million, 0..1. */
export function progressTo(balance: number, target = CONFIG.match.target): number {
  return Math.min(1, Math.max(0, balance / target))
}

/** A win worth playing the player's own victory music. */
export function isBigWin(profit: number, bet: number): boolean {
  return profit >= 250 || (bet > 0 && profit >= bet * 10)
}
