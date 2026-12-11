import { CONFIG } from '../config'
import { draw, handValue, makeShoe, type Card } from './cards'

export type BlackjackOutcome = 'blackjack' | 'win' | 'push' | 'lose' | 'bust' | null

export type BlackjackState = {
  deck: Card[]
  player: Card[]
  dealer: Card[]
  bet: number
  phase: 'player' | 'done'
  doubled: boolean
  outcome: BlackjackOutcome
  /** Total returned to the player: 0 lose, 1 push, 2 win, 2.5 natural blackjack. */
  multiplier: number
  /** Dealer's hole card stays hidden until the player stands. */
  holeHidden: boolean
}

export function newShoe(rng: () => number = Math.random): Card[] {
  return makeShoe(CONFIG.blackjack.decks, rng)
}

export function startBlackjack(deck: Card[], bet: number): BlackjackState {
  let d = deck
  const player: Card[] = []
  const dealer: Card[] = []
  for (let i = 0; i < 2; i += 1) {
    const p = draw(d)
    player.push(p.card)
    d = p.deck
    const h = draw(d)
    dealer.push(h.card)
    d = h.deck
  }
  const playerBJ = handValue(player) === 21
  const dealerBJ = handValue(dealer) === 21
  if (playerBJ || dealerBJ) {
    const outcome: BlackjackOutcome = playerBJ && dealerBJ ? 'push' : playerBJ ? 'blackjack' : 'lose'
    return {
      deck: d,
      player,
      dealer,
      bet,
      phase: 'done',
      doubled: false,
      outcome,
      multiplier: outcome === 'blackjack' ? 2.5 : outcome === 'push' ? 1 : 0,
      holeHidden: false,
    }
  }
  return { deck: d, player, dealer, bet, phase: 'player', doubled: false, outcome: null, multiplier: 0, holeHidden: true }
}

function resolve(s: BlackjackState, deck: Card[]): BlackjackState {
  // Dealer draws to 17, standing on soft 17.
  let d = deck
  const dealer = [...s.dealer]
  while (handValue(dealer) < 17) {
    const next = draw(d)
    dealer.push(next.card)
    d = next.deck
  }
  const pv = handValue(s.player)
  const dv = handValue(dealer)
  let outcome: BlackjackOutcome
  let multiplier: number
  if (pv > 21) {
    outcome = 'bust'
    multiplier = 0
  } else if (dv > 21 || pv > dv) {
    outcome = 'win'
    multiplier = 2
  } else if (pv === dv) {
    outcome = 'push'
    multiplier = 1
  } else {
    outcome = 'lose'
    multiplier = 0
  }
  return { ...s, deck: d, dealer, phase: 'done', outcome, multiplier, holeHidden: false }
}

export function hit(s: BlackjackState): BlackjackState {
  if (s.phase !== 'player') return s
  const next = draw(s.deck)
  const player = [...s.player, next.card]
  const busted = handValue(player) > 21
  if (busted) {
    return { ...s, deck: next.deck, player, phase: 'done', outcome: 'bust', multiplier: 0, holeHidden: false }
  }
  return { ...s, deck: next.deck, player }
}

export function stand(s: BlackjackState): BlackjackState {
  if (s.phase !== 'player') return s
  return resolve(s, s.deck)
}

export function doubleDown(s: BlackjackState): BlackjackState {
  if (s.phase !== 'player' || s.player.length !== 2) return s
  const next = draw(s.deck)
  const player = [...s.player, next.card]
  const doubled = { ...s, deck: next.deck, player, bet: s.bet * 2, doubled: true }
  if (handValue(player) > 21) {
    return { ...doubled, phase: 'done', outcome: 'bust', multiplier: 0, holeHidden: false }
  }
  return resolve(doubled, next.deck)
}
