import { CONFIG } from '../config'
import { bestHand, compareHands, draw, makeShoe, preflopStrength, type Card } from './cards'

/**
 * Compact three-seat Texas Hold'em. Every seat starts the hand with the same stack
 * (min of balance and the hand-stack cap), so the pot never needs side pots.
 */
export type PokerAction = 'fold' | 'call' | 'raise'

export type PokerSeat = {
  id: string
  name: string
  stack: number
  cards: Card[]
  /** Contribution in the current betting round. */
  bet: number
  /** Contribution to the pot this hand. */
  totalBet: number
  folded: boolean
  allIn: boolean
  isBot: boolean
}

export type PokerStreet = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | 'done'

export type PokerState = {
  deck: Card[]
  community: Card[]
  seats: PokerSeat[]
  pot: number
  street: PokerStreet
  toAct: number
  currentBet: number
  minRaise: number
  log: string[]
  winners: string[]
  /** Total returned to each seat at the end (payout, not profit). */
  payouts: Record<string, number>
  dealer: number
}

const nextActive = (s: PokerState, from: number): number => {
  for (let i = 1; i <= s.seats.length; i += 1) {
    const idx = (from + i) % s.seats.length
    if (!s.seats[idx].folded && !s.seats[idx].allIn) return idx
  }
  return from
}

const activeSeats = (s: PokerState): number[] => s.seats.map((seat, i) => (!seat.folded ? i : -1)).filter(i => i >= 0)

export function createPoker(players: { id: string; name: string; stack: number; isBot: boolean }[], rng: () => number = Math.random): PokerState {
  const handStack = Math.min(CONFIG.poker.handStack, ...players.map(p => Math.max(0, Math.floor(p.stack))))
  const deck = makeShoe(1, rng)
  const seats: PokerSeat[] = players.map(p => ({
    id: p.id,
    name: p.name,
    stack: handStack,
    cards: [],
    bet: 0,
    totalBet: 0,
    folded: false,
    allIn: false,
    isBot: p.isBot,
  }))
  let d = deck
  for (let round = 0; round < 2; round += 1) {
    for (const seat of seats) {
      const c = draw(d)
      seat.cards.push(c.card)
      d = c.deck
    }
  }
  const dealer = 0
  const sb = (dealer + 1) % seats.length
  const bb = (dealer + 2) % seats.length
  const post = (i: number, amount: number) => {
    const a = Math.min(amount, seats[i].stack)
    seats[i].stack -= a
    seats[i].bet += a
    seats[i].totalBet += a
    if (seats[i].stack === 0) seats[i].allIn = true
  }
  post(sb, CONFIG.poker.smallBlind)
  post(bb, CONFIG.poker.bigBlind)
  const state: PokerState = {
    deck: d,
    community: [],
    seats,
    pot: seats.reduce((n, s) => n + s.bet, 0),
    street: 'preflop',
    toAct: dealer,
    currentBet: CONFIG.poker.bigBlind,
    minRaise: CONFIG.poker.bigBlind,
    log: [`Blinds ${CONFIG.poker.smallBlind}/${CONFIG.poker.bigBlind}`],
    winners: [],
    payouts: {},
    dealer,
  }
  // A seat that is already all-in from a blind cannot act.
  if (seats[state.toAct].allIn) state.toAct = nextActive(state, state.toAct)
  return state
}

export function callAmount(s: PokerState, index: number): number {
  return Math.max(0, Math.min(s.currentBet - s.seats[index].bet, s.seats[index].stack))
}

export function legalRaise(s: PokerState, index: number): { min: number; max: number } {
  const seat = s.seats[index]
  const max = seat.bet + seat.stack
  const min = Math.min(max, s.currentBet + s.minRaise)
  return { min, max }
}

function endStreet(s: PokerState): PokerState {
  const live = activeSeats(s)
  if (live.length <= 1) return finishHand(s)
  if (s.street === 'river') return showdown(s)
  let deck = s.deck
  const community = [...s.community]
  const add = s.street === 'preflop' ? 3 : 1
  for (let i = 0; i < add; i += 1) {
    const c = draw(deck)
    community.push(c.card)
    deck = c.deck
  }
  const street: PokerStreet = s.street === 'preflop' ? 'flop' : s.street === 'flop' ? 'turn' : 'river'
  const seats = s.seats.map(seat => ({ ...seat, bet: 0 }))
  const next: PokerState = {
    ...s,
    deck,
    community,
    seats,
    street,
    currentBet: 0,
    minRaise: CONFIG.poker.bigBlind,
    toAct: nextActive({ ...s, seats }, s.dealer),
    log: [...s.log, street === 'flop' ? 'Flop' : street === 'turn' ? 'Turn' : 'River'],
  }
  // Everyone all-in: run out the remaining board.
  if (activeSeats(next).length <= 1 || next.seats.every(seat => seat.folded || seat.allIn)) return runOut(next)
  return next
}

function runOut(s: PokerState): PokerState {
  let state = s
  while (state.street !== 'river') {
    let deck = state.deck
    const community = [...state.community]
    for (let i = 0; i < (state.street === 'preflop' ? 3 : 1); i += 1) {
      const c = draw(deck)
      community.push(c.card)
      deck = c.deck
    }
    state = {
      ...state,
      deck,
      community,
      street: state.street === 'preflop' ? 'flop' : state.street === 'flop' ? 'turn' : 'river',
      seats: state.seats.map(seat => ({ ...seat, bet: 0 })),
    }
  }
  return showdown(state)
}

function showdown(s: PokerState): PokerState {
  const live = activeSeats(s)
  const hands = live.map(i => ({ i, hand: bestHand([...s.seats[i].cards, ...s.community]) }))
  let best = hands[0]
  for (const h of hands.slice(1)) if (compareHands(h.hand, best.hand) > 0) best = h
  const winners = hands.filter(h => compareHands(h.hand, best.hand) === 0).map(h => h.i)
  const share = Math.floor(s.pot / winners.length)
  const payouts: Record<string, number> = {}
  const seats = s.seats.map((seat, i) => {
    const win = winners.includes(i) ? share : 0
    if (win > 0) payouts[seat.id] = win
    return { ...seat, stack: seat.stack + win }
  })
  return {
    ...s,
    seats,
    street: 'done',
    winners: winners.map(i => s.seats[i].id),
    payouts,
    log: [...s.log, `${winners.map(i => s.seats[i].name).join(' e ')} venceu com ${best.hand.name}`],
  }
}

function finishHand(s: PokerState): PokerState {
  const live = activeSeats(s)
  const winner = live[0]
  const payouts: Record<string, number> = {}
  const seats = s.seats.map((seat, i) => {
    if (i !== winner) return seat
    payouts[seat.id] = s.pot
    return { ...seat, stack: seat.stack + s.pot }
  })
  return {
    ...s,
    seats,
    street: 'done',
    winners: winner === undefined ? [] : [s.seats[winner].id],
    payouts,
    log: [...s.log, `${s.seats[winner]?.name ?? ''} levou o pote`],
  }
}

/** Apply one action and advance the betting round when it is complete. */
export function act(s: PokerState, index: number, action: PokerAction, raiseTo = 0): PokerState {
  if (s.street === 'done' || index !== s.toAct) return s
  const seats = s.seats.map(seat => ({ ...seat }))
  const seat = seats[index]
  if (action === 'fold') {
    seat.folded = true
    const next: PokerState = { ...s, seats, log: [...s.log, `${seat.name} desistiu`] }
    if (activeSeats(next).length <= 1) return finishHand(next)
    return advance(next)
  }
  if (action === 'raise') {
    const max = seat.bet + seat.stack
    const target = Math.max(s.currentBet + s.minRaise, Math.min(raiseTo, max))
    const add = Math.min(seat.stack, target - seat.bet)
    seat.stack -= add
    seat.bet += add
    seat.totalBet += add
    if (seat.stack === 0) seat.allIn = true
    const raised = seat.bet > s.currentBet
    const next: PokerState = {
      ...s,
      seats,
      pot: s.pot + add,
      currentBet: Math.max(s.currentBet, seat.bet),
      minRaise: raised ? Math.max(s.minRaise, seat.bet - s.currentBet) : s.minRaise,
      log: [...s.log, `${seat.name} apostou ${seat.bet}`],
    }
    return advance(next)
  }
  // call
  const add = callAmount(s, index)
  seat.stack -= add
  seat.bet += add
  seat.totalBet += add
  if (seat.stack === 0) seat.allIn = true
  return advance({ ...s, seats, pot: s.pot + add, log: [...s.log, `${seat.name} igualou ${seat.bet}`] })
}

function advance(s: PokerState): PokerState {
  const live = activeSeats(s)
  if (live.length <= 1) return finishHand(s)
  const allMatched = live.every(i => s.seats[i].bet >= s.currentBet || s.seats[i].allIn)
  const everyoneAllIn = s.seats.every(seat => seat.folded || seat.allIn)
  if (allMatched && (everyoneAllIn || s.seats.every(seat => seat.folded || seat.allIn || seat.bet >= s.currentBet))) {
    return endStreet(s)
  }
  return { ...s, toAct: nextActive(s, s.toAct) }
}

/** Simple but plausible bot policy. */
export function botAction(s: PokerState, index: number, rng: () => number = Math.random): { action: PokerAction; raiseTo?: number } {
  const seat = s.seats[index]
  const toCall = callAmount(s, index)
  const potOdds = toCall / Math.max(1, s.pot + toCall)
  const strength =
    s.community.length === 0
      ? preflopStrength(seat.cards)
      : Math.min(1, 0.15 + bestHand([...seat.cards, ...s.community]).category / 9)
  const noise = rng() * 0.2 - 0.1
  const score = strength + noise
  if (toCall > 0 && score < potOdds + 0.16) return { action: 'fold' }
  if (score > 0.66 && rng() < 0.55) {
    const legal = legalRaise(s, index)
    const raiseTo = Math.min(legal.max, Math.max(legal.min, s.currentBet + Math.round((s.pot + toCall) * 0.5)))
    if (raiseTo > s.currentBet) return { action: 'raise', raiseTo }
  }
  return { action: 'call' }
}
