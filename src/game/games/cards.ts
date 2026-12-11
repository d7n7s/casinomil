/**
 * Playing cards shared by blackjack, baccarat and poker: deck building, blackjack values and a
 * compact five-card poker evaluator. Pure functions with an injected RNG for deterministic tests.
 */
export type Suit = '♠' | '♥' | '♦' | '♣'
export const SUITS: readonly Suit[] = ['♠', '♥', '♦', '♣']
export type Card = { rank: number; suit: Suit }

export const RANK_LABELS: Record<number, string> = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }

export function rankLabel(card: Card): string {
  return RANK_LABELS[card.rank] ?? String(card.rank)
}

export function isRed(card: Card): boolean {
  return card.suit === '♥' || card.suit === '♦'
}

/** Build a shuffled shoe. `rng` returns [0, 1). */
export function makeShoe(decks: number, rng: () => number): Card[] {
  const cards: Card[] = []
  for (let d = 0; d < decks; d += 1) for (const suit of SUITS) for (let rank = 1; rank <= 13; rank += 1) cards.push({ rank, suit })
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}

/** Draw the top card; the input array is not mutated. */
export function draw(deck: readonly Card[]): { card: Card; deck: Card[] } {
  const rest = deck.slice(1)
  const card = deck[0] ?? { rank: 1, suit: '♠' }
  return { card, deck: rest.length > 8 ? rest : makeShoe(1, Math.random) }
}

/** Blackjack total; aces count 11 while that does not bust. */
export function handValue(cards: readonly Card[]): number {
  let total = 0
  let aces = 0
  for (const c of cards) {
    if (c.rank === 1) {
      aces += 1
      total += 11
    } else total += Math.min(10, c.rank)
  }
  while (total > 21 && aces > 0) {
    total -= 10
    aces -= 1
  }
  return total
}

export function isSoft(cards: readonly Card[]): boolean {
  let total = 0
  let aces = 0
  for (const c of cards) {
    if (c.rank === 1) {
      aces += 1
      total += 11
    } else total += Math.min(10, c.rank)
  }
  return total <= 21 && aces > 0 && total - 10 * aces <= 21
}

export type PokerHand = { category: number; tiebreak: number[]; name: string }

export const POKER_NAMES = ['Carta alta', 'Par', 'Dois pares', 'Trinca', 'Sequência', 'Flush', 'Full House', 'Poker', 'Straight Flush']

/** Evaluate exactly five cards. Higher category and lexicographic tiebreak wins. */
export function evaluate5(cards: readonly Card[]): PokerHand {
  const ranks = cards.map(c => c.rank).sort((a, b) => b - a)
  const counts = new Map<number, number>()
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1)
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])
  const flush = cards.every(c => c.suit === cards[0].suit)
  const unique = [...new Set(ranks)].sort((a, b) => b - a)
  let straight = false
  let straightHigh = 0
  if (unique.length === 5) {
    if (unique[0] - unique[4] === 4) {
      straight = true
      straightHigh = unique[0]
    } else if (unique[0] === 14 && unique[1] === 5) {
      // Wheel: A-2-3-4-5 (aces are rank 1 in the deck, so treat 1 as 14 here).
      straight = true
      straightHigh = 5
    }
  }
  const name = (category: number) => POKER_NAMES[category]
  if (flush && straight) return { category: 8, tiebreak: [straightHigh], name: name(8) }
  if (groups[0][1] === 4) return { category: 7, tiebreak: [groups[0][0], groups[1][0]], name: name(7) }
  if (groups[0][1] === 3 && groups[1][1] === 2) return { category: 6, tiebreak: [groups[0][0], groups[1][0]], name: name(6) }
  if (flush) return { category: 5, tiebreak: ranks, name: name(5) }
  if (straight) return { category: 4, tiebreak: [straightHigh], name: name(4) }
  if (groups[0][1] === 3) return { category: 3, tiebreak: [groups[0][0], ...groups.slice(1).map(g => g[0])], name: name(3) }
  if (groups[0][1] === 2 && groups[1][1] === 2) return { category: 2, tiebreak: [groups[0][0], groups[1][0], groups[2][0]], name: name(2) }
  if (groups[0][1] === 2) return { category: 1, tiebreak: [groups[0][0], ...groups.slice(1).map(g => g[0])], name: name(1) }
  return { category: 0, tiebreak: ranks, name: name(0) }
}

export function compareHands(a: PokerHand, b: PokerHand): number {
  if (a.category !== b.category) return a.category - b.category
  for (let i = 0; i < Math.max(a.tiebreak.length, b.tiebreak.length); i += 1) {
    const d = (a.tiebreak[i] ?? 0) - (b.tiebreak[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/** Best five-card hand from 5–7 cards. */
export function bestHand(cards: readonly Card[]): PokerHand {
  if (cards.length < 5) return evaluate5(cards)
  let best = evaluate5(cards.slice(0, 5))
  const n = cards.length
  for (let a = 0; a < n; a += 1)
    for (let b = a + 1; b < n; b += 1)
      for (let c = b + 1; c < n; c += 1)
        for (let d = c + 1; d < n; d += 1)
          for (let e = d + 1; e < n; e += 1) {
            const hand = evaluate5([cards[a], cards[b], cards[c], cards[d], cards[e]])
            if (compareHands(hand, best) > 0) best = hand
          }
  return best
}

/** Rough preflop strength 0..1 used by the poker bots. */
export function preflopStrength(cards: readonly Card[]): number {
  const [a, b] = cards
  const high = Math.max(a.rank === 1 ? 14 : a.rank, b.rank === 1 ? 14 : b.rank)
  const low = Math.min(a.rank === 1 ? 14 : a.rank, b.rank === 1 ? 14 : b.rank)
  const pair = a.rank === b.rank
  const suited = a.suit === b.suit
  const gap = high - low
  let s = (high + low) / 28
  if (pair) s += 0.32
  if (suited) s += 0.08
  if (gap === 1) s += 0.06
  if (high === 14) s += 0.06
  return Math.min(1, s)
}
