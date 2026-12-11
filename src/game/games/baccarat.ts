import { CONFIG } from '../config'
import { draw, handValue, makeShoe, type Card } from './cards'

export type BaccaratBet = 'player' | 'banker' | 'tie'
export type BaccaratResult = 'player' | 'banker' | 'tie'

export type BaccaratState = {
  deck: Card[]
  player: Card[]
  banker: Card[]
  bet: BaccaratBet
  result: BaccaratResult
  /** Total multiplier for the chosen bet: 0 lose, 1 push (tie on player/banker), win multipliers. */
  multiplier: number
}

export function newBaccaratShoe(rng: () => number = Math.random): Card[] {
  return makeShoe(CONFIG.baccarat.decks, rng)
}

const value = (cards: readonly Card[]): number => handValue(cards) % 10

/** Punto Banco draw rules (player third card decides the banker's draw). */
export function dealBaccarat(deck: Card[], bet: BaccaratBet): BaccaratState {
  let d = deck
  const player: Card[] = []
  const banker: Card[] = []
  for (let i = 0; i < 2; i += 1) {
    const p = draw(d)
    player.push(p.card)
    d = p.deck
    const b = draw(d)
    banker.push(b.card)
    d = b.deck
  }
  let pv = value(player)
  let bv = value(banker)
  let playerThird: Card | null = null

  if (pv < 8 && bv < 8) {
    if (pv <= 5) {
      const p = draw(d)
      playerThird = p.card
      player.push(p.card)
      d = p.deck
      pv = value(player)
    }
    const drawBanker = (() => {
      if (playerThird === null) return bv <= 5
      const t = Math.min(9, playerThird.rank === 1 ? 1 : playerThird.rank >= 10 ? 0 : playerThird.rank)
      switch (bv) {
        case 0: case 1: case 2: return true
        case 3: return t !== 8
        case 4: return t >= 2 && t <= 7
        case 5: return t >= 4 && t <= 7
        case 6: return t === 6 || t === 7
        default: return false
      }
    })()
    if (drawBanker) {
      const b = draw(d)
      banker.push(b.card)
      d = b.deck
      bv = value(banker)
    }
  }

  const result: BaccaratResult = pv > bv ? 'player' : bv > pv ? 'banker' : 'tie'
  const multiplier =
    result === 'tie'
      ? bet === 'tie' ? 9 : 1
      : bet === result
        ? bet === 'banker' ? 1.95 : 2
        : 0
  return { deck: d, player, banker, bet, result, multiplier }
}
