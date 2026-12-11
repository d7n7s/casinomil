import type { Audio } from '../engine/audio'
import type { Casino } from '../game/casino'
import { CONFIG } from '../game/config'
import type { Match } from '../game/match'
import { CHIPS, formatMoney } from '../game/rules'
import type { GameId } from '../game/world'
import { SLOT_LABELS, SLOT_SYMBOLS, slotsPayout, spinSlots, type SlotSymbol } from '../game/games/slots'
import { betLabel, rouletteColor, roulettePayout, spinRoulette, type RouletteBet } from '../game/games/roulette'
import { doubleDown, hit, newShoe, stand, startBlackjack, type BlackjackState } from '../game/games/blackjack'
import { dealBaccarat, newBaccaratShoe, type BaccaratBet, type BaccaratState } from '../game/games/baccarat'
import { bestHand, handValue, rankLabel, isRed, type Card } from '../game/games/cards'
import { newCraps, rollCraps, type CrapsState } from '../game/games/craps'
import { crashPoint, multiplierAt } from '../game/games/crash'
import { spinWheel, WHEEL_LABELS, WHEEL_SEGMENTS, wheelMultiplier } from '../game/games/show'
import { act, botAction, callAmount, createPoker, legalRaise, type PokerAction, type PokerState } from '../game/games/poker'
import { button, h, signed } from './dom'

export type Session = {
  match: Match
  casino: Casino
  audio: Audio
  slotIndex: number
  close: () => void
  toast: (text: string, kind: 'win' | 'lose' | 'info') => void
  celebrate: (profit: number, detail: string, jackpot: boolean) => void
  changed: () => void
}

export type PanelHandle = { root: HTMLElement; destroy: () => void }

type Shell = { root: HTMLElement; body: HTMLElement; foot: HTMLElement }

function panel(s: Session, title: string, subtitle: string): Shell {
  const root = h('div', 'panel')
  const head = h('div', 'panel-head')
  const titles = h('div', 'panel-titles')
  titles.append(h('h2', '', title), h('p', '', subtitle))
  const close = button('✕', 'icon-btn panel-close', () => s.close())
  close.setAttribute('aria-label', 'Sair da mesa')
  head.append(titles, close)
  const body = h('div', 'panel-body')
  const foot = h('div', 'panel-foot')
  root.append(head, body, foot)
  return { root, body, foot }
}

export type BetBar = {
  root: HTMLElement
  get: () => number
  set: (value: number) => void
  refresh: () => void
  setDisabled: (disabled: boolean) => void
}

/** Chip selector shared by every game: tap chips to build a stake. */
function betBar(s: Session, max: number, initial = 10): BetBar {
  const root = h('div', 'bet-bar')
  const top = h('div', 'bet-top')
  const amount = h('strong', 'bet-amount')
  const clearBtn = button('Limpar', 'btn ghost small', () => set(0))
  const maxBtn = button('Máx.', 'btn ghost small', () => set(max))
  top.append(h('span', 'bet-label', 'Aposta'), amount, h('span', 'spacer'), clearBtn, maxBtn)
  const row = h('div', 'chip-row')
  let bet = Math.max(1, Math.min(initial, max, Math.floor(s.match.you.balance)))
  const clamp = (v: number) => Math.max(0, Math.min(Math.floor(v), max, Math.floor(s.match.you.balance)))
  function set(v: number) {
    bet = clamp(v)
    amount.textContent = formatMoney(bet)
  }
  for (const chip of CHIPS) {
    const b = button(chip.value >= 1000 ? '1K' : String(chip.value), 'chip')
    b.style.setProperty('--chip', chip.color)
    b.style.setProperty('--chip-edge', chip.edge)
    b.title = `Ficha ${chip.name} — $${chip.value}`
    b.addEventListener('click', () => {
      set(bet + chip.value)
      s.audio.play('chip')
    })
    row.append(b)
  }
  root.append(top, row)
  set(bet)
  return {
    root,
    get: () => bet,
    set,
    refresh: () => set(bet),
    setDisabled: disabled => root.classList.toggle('is-disabled', disabled),
  }
}

function settleRound(s: Session, game: string, bet: number, multiplier: number, detail: string, jackpot = false) {
  const res = s.match.resolveBet(game, bet, multiplier, detail)
  s.casino.clearBets()
  s.changed()
  if (res.profit > 0) {
    s.audio.play(jackpot ? 'jackpot' : res.bigWin ? 'bigwin' : 'win')
    if (res.bigWin || jackpot) s.celebrate(res.profit, detail, jackpot)
    s.toast(`${detail} · ${signed(res.profit)}`, 'win')
  } else if (res.profit < 0) {
    s.audio.play('lose')
    s.toast(`${detail} · ${signed(res.profit)}`, 'lose')
  } else {
    s.toast(`${detail} · devolvido`, 'info')
  }
  return res
}

function cardEl(card: Card, hidden = false): HTMLElement {
  const el = h('div', `card${hidden ? ' back' : isRed(card) ? ' red' : ''}`)
  if (hidden) {
    el.append(h('span', 'card-back', 'CM'))
  } else {
    el.append(h('b', '', rankLabel(card)), h('i', '', card.suit))
  }
  return el
}

function cardsRow(cards: Card[], hiddenIndex = -1): HTMLElement {
  const row = h('div', 'cards')
  cards.forEach((card, i) => row.append(cardEl(card, i === hiddenIndex)))
  return row
}

/* ------------------------------------------------------------------ slots */

function slotsPanel(s: Session): PanelHandle {
  const sh = panel(s, 'Slots', 'Três diamantes pagam 50x. Duas iguais devolvem algo.')
  const reels = h('div', 'reels')
  const cells = [0, 1, 2].map(() => {
    const cell = h('div', 'reel', '🍒')
    reels.append(cell)
    return cell
  })
  const status = h('div', 'status', 'Escolhe a aposta e gira os carretos.')
  const paytable = h('div', 'paytable')
  for (const sym of SLOT_SYMBOLS) {
    const item = h('span', 'pay-item', `${SLOT_LABELS[sym]} 3× ${[3, 4, 6, 10, 20, 50][SLOT_SYMBOLS.indexOf(sym)]}x`)
    paytable.append(item)
  }
  const bar = betBar(s, CONFIG.slots.maxBet, 10)
  const spinBtn = button('Girar', 'btn primary big')
  sh.body.append(reels, status, paytable)
  sh.foot.append(bar.root, spinBtn)
  const screen = s.casino.slotScreen(s.slotIndex)
  let spinning = false
  let timer = 0

  function spin() {
    if (spinning) return
    const bet = bar.get()
    if (bet < CONFIG.match.minBet) {
      s.toast('Escolhe uma aposta.', 'info')
      return
    }
    if (!s.match.placeBet(bet)) {
      s.toast('Saldo insuficiente para esta aposta.', 'lose')
      return
    }
    spinning = true
    bar.setDisabled(true)
    spinBtn.disabled = true
    s.audio.play('reel')
    s.changed()
    const result = spinSlots()
    let ticks = 0
    timer = window.setInterval(() => {
      ticks += 1
      const fake: SlotSymbol[] = [0, 1, 2].map(() => SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)])
      cells.forEach((cell, i) => (cell.textContent = SLOT_LABELS[fake[i]]))
      screen?.draw(fake, true, ticks * 0.06)
      s.audio.play('reel')
      if (ticks >= 20) {
        window.clearInterval(timer)
        cells.forEach((cell, i) => (cell.textContent = SLOT_LABELS[result[i]]))
        screen?.draw([...result], false, 0)
        s.audio.play('stop')
        const pay = slotsPayout(result)
        status.textContent = `${pay.label}${pay.multiplier > 0 ? ` · ${pay.multiplier}x` : ''}`
        settleRound(s, 'slots', bet, pay.multiplier, pay.label, pay.jackpot)
        reels.classList.add('is-win')
        window.setTimeout(() => reels.classList.remove('is-win'), 900)
        spinning = false
        bar.setDisabled(false)
        spinBtn.disabled = false
        bar.refresh()
      }
    }, 80)
  }
  spinBtn.addEventListener('click', spin)
  return {
    root: sh.root,
    destroy: () => window.clearInterval(timer),
  }
}

/* --------------------------------------------------------------- roulette */

const OUTSIDE: { bet: RouletteBet; label: string; cls: string }[] = [
  { bet: { kind: 'red' }, label: 'Vermelho', cls: 'red' },
  { bet: { kind: 'black' }, label: 'Preto', cls: 'black' },
  { bet: { kind: 'odd' }, label: 'Ímpar', cls: '' },
  { bet: { kind: 'even' }, label: 'Par', cls: '' },
  { bet: { kind: 'low' }, label: '1–18', cls: '' },
  { bet: { kind: 'high' }, label: '19–36', cls: '' },
  { bet: { kind: 'dozen', index: 1 }, label: '1.ª dúzia', cls: '' },
  { bet: { kind: 'dozen', index: 2 }, label: '2.ª dúzia', cls: '' },
  { bet: { kind: 'dozen', index: 3 }, label: '3.ª dúzia', cls: '' },
  { bet: { kind: 'column', index: 1 }, label: 'Coluna 1', cls: '' },
  { bet: { kind: 'column', index: 2 }, label: 'Coluna 2', cls: '' },
  { bet: { kind: 'column', index: 3 }, label: 'Coluna 3', cls: '' },
]

function roulettePanel(s: Session): PanelHandle {
  const sh = panel(s, 'Roleta Europeia', 'Um zero, 37 números. Pleno paga 36x.')
  let selected: RouletteBet = { kind: 'red' }
  let busy = false
  const selectedLabel = h('div', 'selection')
  const grid = h('div', 'roulette-grid')
  const zero = button('0', 'num green')
  zero.addEventListener('click', () => select({ kind: 'straight', number: 0 }))
  grid.append(zero)
  const numberButtons: HTMLButtonElement[] = []
  for (let n = 1; n <= 36; n += 1) {
    const b = button(String(n), `num ${rouletteColor(n) === 'red' ? 'red' : 'black'}`)
    b.addEventListener('click', () => select({ kind: 'straight', number: n }))
    grid.append(b)
    numberButtons.push(b)
  }
  const outside = h('div', 'outside-bets')
  const outsideButtons = OUTSIDE.map(item => {
    const b = button(item.label, `outside ${item.cls}`)
    b.addEventListener('click', () => select(item.bet))
    outside.append(b)
    return b
  })
  const result = h('div', 'roulette-result', 'Escolhe uma aposta.')
  const history = h('div', 'history-strip')
  const recent: number[] = []
  const bar = betBar(s, CONFIG.roulette.maxBet, 10)
  const spinBtn = button('Apostar e girar', 'btn primary big')
  sh.body.append(selectedLabel, grid, outside, result, history)
  sh.foot.append(bar.root, spinBtn)

  function same(a: RouletteBet, b: RouletteBet): boolean {
    if (a.kind !== b.kind) return false
    if (a.kind === 'straight' && b.kind === 'straight') return a.number === b.number
    if ((a.kind === 'dozen' || a.kind === 'column') && (b.kind === 'dozen' || b.kind === 'column')) return a.index === b.index
    return true
  }

  function select(bet: RouletteBet) {
    if (busy) return
    selected = bet
    s.audio.play('chip')
    selectedLabel.textContent = `Aposta: ${betLabel(bet)}`
    const index = OUTSIDE.findIndex(o => same(o.bet, bet))
    outsideButtons.forEach((b, i) => b.classList.toggle('is-selected', i === index))
    numberButtons.forEach((b, i) => b.classList.toggle('is-selected', bet.kind === 'straight' && bet.number === i + 1))
    zero.classList.toggle('is-selected', bet.kind === 'straight' && bet.number === 0)
    s.casino.showBet('roulette', bar.get())
  }

  function renderHistory() {
    history.replaceChildren()
    recent.slice(0, 10).forEach(n => history.append(h('span', `hist ${rouletteColor(n)}`, String(n))))
  }

  function spin() {
    if (busy) return
    const bet = bar.get()
    if (bet < CONFIG.match.minBet) {
      s.toast('Escolhe uma aposta.', 'info')
      return
    }
    if (!s.match.placeBet(bet)) {
      s.toast('Saldo insuficiente para esta aposta.', 'lose')
      return
    }
    busy = true
    bar.setDisabled(true)
    spinBtn.disabled = true
    s.changed()
    s.casino.showBet('roulette', bet)
    s.casino.propsFor('roulette')?.spinHolo()
    s.audio.play('spin')
    result.textContent = 'A roda está a girar…'
    result.className = 'roulette-result'
    window.setTimeout(() => {
      const n = spinRoulette()
      const color = rouletteColor(n)
      const mult = roulettePayout(selected, n)
      recent.unshift(n)
      renderHistory()
      result.textContent = `${n} · ${color === 'red' ? 'Vermelho' : color === 'black' ? 'Preto' : 'Verde'} · ${betLabel(selected)}`
      result.className = `roulette-result is-${color}`
      settleRound(s, 'roulette', bet, mult, `${betLabel(selected)} — ${n}`)
      busy = false
      bar.setDisabled(false)
      spinBtn.disabled = false
      bar.refresh()
      selectedLabel.textContent = `Aposta: ${betLabel(selected)}`
    }, 2600)
  }
  spinBtn.addEventListener('click', spin)
  select(selected)
  return {
    root: sh.root,
    destroy: () => s.casino.clearBets(),
  }
}

/* --------------------------------------------------------------- blackjack */

const BJ_LABELS: Record<string, string> = {
  blackjack: 'Blackjack natural!',
  win: 'Ganhaste a mão.',
  push: 'Empate, aposta devolvida.',
  lose: 'O dealer ganhou.',
  bust: 'Passaste de 21.',
}

function blackjackPanel(s: Session): PanelHandle {
  const sh = panel(s, 'Blackjack', 'Chega perto de 21 sem passar. O dealer para no 17.')
  const dealerRow = h('div', 'hand')
  const dealerTotal = h('div', 'hand-total', 'Dealer')
  const playerRow = h('div', 'hand')
  const playerTotal = h('div', 'hand-total', 'Tu')
  const felt = h('div', 'felt')
  felt.append(dealerTotal, dealerRow, h('div', 'felt-line'), playerTotal, playerRow)
  const status = h('div', 'status', 'Faz a tua aposta e pede cartas.')
  const actions = h('div', 'actions')
  const dealBtn = button('Dar cartas', 'btn primary')
  const hitBtn = button('Pedir', 'btn')
  const standBtn = button('Ficar', 'btn')
  const doubleBtn = button('Dobrar', 'btn')
  actions.append(dealBtn, hitBtn, standBtn, doubleBtn)
  const bar = betBar(s, CONFIG.blackjack.maxBet, 25)
  sh.body.append(felt, status)
  sh.foot.append(bar.root, actions)

  let state: BlackjackState | null = null
  let deck = newShoe()
  let busy = false

  function sync(): void {
    if (!state) return
    s.casino.propsFor('blackjack')?.setCards(state.player, state.dealer, state.holeHidden)
  }

  function setActions(inRound: boolean): void {
    hitBtn.disabled = !inRound || busy || state?.phase !== 'player'
    standBtn.disabled = !inRound || busy || state?.phase !== 'player'
    doubleBtn.disabled = !inRound || busy || state?.phase !== 'player' || state.player.length !== 2 || state.bet > s.match.you.balance
    dealBtn.disabled = busy
    bar.setDisabled(busy)
  }

  function render(): void {
    if (!state) {
      dealerRow.replaceChildren()
      playerRow.replaceChildren()
      dealerTotal.textContent = 'Dealer'
      playerTotal.textContent = 'Tu'
      return
    }
    const hiddenIndex = state.holeHidden ? 1 : -1
    dealerRow.replaceChildren(...cardsRow(state.dealer, hiddenIndex).childNodes)
    playerRow.replaceChildren(...cardsRow(state.player).childNodes)
    const dealerShown = state.holeHidden ? handValue(state.dealer.slice(0, 1)) : handValue(state.dealer)
    dealerTotal.textContent = `Dealer · ${dealerShown}${state.holeHidden ? ' + ?' : ''}`
    playerTotal.textContent = `Tu · ${handValue(state.player)}`
  }

  function finish(): void {
    if (!state) return
    const label = BJ_LABELS[state.outcome ?? 'lose'] ?? 'Mão terminada.'
    status.textContent = `${label} (${state.outcome === 'blackjack' ? '2,5x' : `${state.multiplier}x`})`
    settleRound(s, 'blackjack', state.bet, state.multiplier, label, state.outcome === 'blackjack')
    sync()
    render()
    setActions(false)
    busy = false
    dealBtn.textContent = 'Nova mão'
    dealBtn.disabled = false
    bar.refresh()
  }

  function deal(): void {
    if (busy) return
    const bet = bar.get()
    if (bet < CONFIG.match.minBet) {
      s.toast('Escolhe uma aposta.', 'info')
      return
    }
    if (!s.match.placeBet(bet)) {
      s.toast('Saldo insuficiente para esta aposta.', 'lose')
      return
    }
    s.changed()
    busy = false
    state = startBlackjack(deck, bet)
    deck = state.deck
    status.textContent = state.phase === 'player' ? 'Pedir, ficar ou dobrar?' : 'Cartas distribuídas.'
    s.audio.play('card')
    sync()
    render()
    setActions(true)
    if (state.phase === 'done') finish()
    else {
      doubleBtn.disabled = bet > s.match.you.balance
      bar.setDisabled(true)
      dealBtn.disabled = true
    }
  }

  function doHit(): void {
    if (!state || state.phase !== 'player' || busy) return
    state = hit(state)
    deck = state.deck
    s.audio.play('card')
    sync()
    render()
    setActions(true)
    if (state.phase === 'done') finish()
  }

  function doStand(): void {
    if (!state || state.phase !== 'player' || busy) return
    state = stand(state)
    deck = state.deck
    s.audio.play('card')
    sync()
    render()
    finish()
  }

  function doDouble(): void {
    if (!state || state.phase !== 'player' || busy || state.player.length !== 2) return
    if (!s.match.placeBet(state.bet)) {
      s.toast('Não tens saldo para dobrar.', 'lose')
      return
    }
    s.changed()
    state = doubleDown(state)
    deck = state.deck
    s.audio.play('card')
    sync()
    render()
    finish()
  }

  dealBtn.addEventListener('click', deal)
  hitBtn.addEventListener('click', doHit)
  standBtn.addEventListener('click', doStand)
  doubleBtn.addEventListener('click', doDouble)
  render()
  setActions(false)
  return {
    root: sh.root,
    destroy: () => s.casino.propsFor('blackjack')?.clearCards(),
  }
}

/* ---------------------------------------------------------------- baccarat */

const BAC_LABELS: Record<BaccaratBet, string> = { player: 'Player', banker: 'Banker', tie: 'Empate' }

function baccaratPanel(s: Session): PanelHandle {
  const sh = panel(s, 'Bacará', 'Punto Banco: chega mais perto de 9. Empate paga 9x.')
  const choices = h('div', 'choices')
  const playerBtn = button('Player · 2x', 'choice')
  const bankerBtn = button('Banker · 1,95x', 'choice')
  const tieBtn = button('Empate · 9x', 'choice')
  choices.append(playerBtn, bankerBtn, tieBtn)
  let choice: BaccaratBet = 'player'
  const felt = h('div', 'felt')
  const playerRow = h('div', 'hand')
  const bankerRow = h('div', 'hand')
  felt.append(h('div', 'hand-total', 'Player'), playerRow, h('div', 'felt-line'), h('div', 'hand-total', 'Banker'), bankerRow)
  const status = h('div', 'status', 'Escolhe um lado e distribui as cartas.')
  const bar = betBar(s, CONFIG.baccarat.maxBet, 25)
  const dealBtn = button('Dar', 'btn primary big')
  sh.body.append(choices, felt, status)
  sh.foot.append(bar.root, dealBtn)
  let state: BaccaratState | null = null
  let deck = newBaccaratShoe()
  let busy = false

  function select(bet: BaccaratBet) {
    if (busy) return
    choice = bet
    playerBtn.classList.toggle('is-selected', bet === 'player')
    bankerBtn.classList.toggle('is-selected', bet === 'banker')
    tieBtn.classList.toggle('is-selected', bet === 'tie')
    s.audio.play('chip')
  }

  function deal(): void {
    if (busy) return
    const bet = bar.get()
    if (bet < CONFIG.match.minBet) {
      s.toast('Escolhe uma aposta.', 'info')
      return
    }
    if (!s.match.placeBet(bet)) {
      s.toast('Saldo insuficiente para esta aposta.', 'lose')
      return
    }
    busy = true
    bar.setDisabled(true)
    dealBtn.disabled = true
    s.changed()
    state = dealBaccarat(deck, choice)
    deck = state.deck
    s.audio.play('card')
    playerRow.replaceChildren(...cardsRow(state.player).childNodes)
    bankerRow.replaceChildren(...cardsRow(state.banker).childNodes)
    s.casino.propsFor('baccarat')?.setCards(state.player, state.banker)
    const result = state.result === 'tie' ? 'Empate' : state.result === 'player' ? 'Player vence' : 'Banker vence'
    status.textContent = `Player ${handValue(state.player) % 10} · Banker ${handValue(state.banker) % 10} — ${result}`
    window.setTimeout(() => {
      settleRound(s, 'baccarat', bet, state?.multiplier ?? 0, `${BAC_LABELS[choice]} — ${result}`)
      busy = false
      bar.setDisabled(false)
      dealBtn.disabled = false
      dealBtn.textContent = 'Nova mão'
      bar.refresh()
    }, 700)
  }

  playerBtn.addEventListener('click', () => select('player'))
  bankerBtn.addEventListener('click', () => select('banker'))
  tieBtn.addEventListener('click', () => select('tie'))
  dealBtn.addEventListener('click', deal)
  select('player')
  return {
    root: sh.root,
    destroy: () => s.casino.propsFor('baccarat')?.clearCards(),
  }
}

/* ------------------------------------------------------------------- craps */

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }

function dieEl(): { el: HTMLElement; set: (value: number) => void } {
  const el = h('div', 'die')
  const set = (value: number) => {
    el.replaceChildren()
    for (let i = 0; i < 9; i += 1) {
      const pip = h('i', `pip${(PIPS[value] ?? PIPS[1]).includes(i) ? ' on' : ''}`)
      el.append(pip)
    }
    el.dataset.value = String(value)
  }
  set(1)
  return { el, set }
}

function crapsPanel(s: Session): PanelHandle {
  const sh = panel(s, 'Craps', 'Pass line: tira 7 ou 11 na saída, ou repete o ponto antes de um 7.')
  const dice = h('div', 'dice-pair')
  const d1 = dieEl()
  const d2 = dieEl()
  dice.append(d1.el, d2.el)
  const point = h('div', 'point-badge', 'Saída')
  const status = h('div', 'status', 'Faz a aposta e lança os dados.')
  const history = h('div', 'history-strip')
  const rolls: number[] = []
  const bar = betBar(s, CONFIG.craps.maxBet, 25)
  const rollBtn = button('Lançar dados', 'btn primary big')
  sh.body.append(dice, point, status, history)
  sh.foot.append(bar.root, rollBtn)
  let state: CrapsState = newCraps()
  let bet = 0
  let inRound = false
  let busy = false

  function renderHistory() {
    history.replaceChildren()
    rolls.slice(0, 10).forEach(total => history.append(h('span', `hist${total === 7 ? ' seven' : ''}`, String(total))))
  }

  function roll() {
    if (busy) return
    if (!inRound) {
      bet = bar.get()
      if (bet < CONFIG.match.minBet) {
        s.toast('Escolhe uma aposta.', 'info')
        return
      }
      if (!s.match.placeBet(bet)) {
        s.toast('Saldo insuficiente para esta aposta.', 'lose')
        return
      }
      inRound = true
      s.changed()
      bar.setDisabled(true)
    }
    busy = true
    rollBtn.disabled = true
    s.audio.play('dice')
    state = rollCraps(state)
    d1.set(state.dice[0])
    d2.set(state.dice[1])
    s.casino.propsFor('craps')?.setDice(state.dice)
    rolls.unshift(state.total)
    renderHistory()
    window.setTimeout(() => {
      busy = false
      rollBtn.disabled = false
      if (state.outcome === 'win') {
        point.textContent = 'Ganhaste!'
        point.className = 'point-badge win'
        status.textContent = `${state.total}! Pass line paga 2x.`
        settleRound(s, 'craps', bet, 2, `Pass line ${state.total}`)
        endRound()
      } else if (state.outcome === 'lose') {
        point.textContent = 'Sete fora'
        point.className = 'point-badge lose'
        status.textContent = `${state.total}. O banco levou a aposta.`
        settleRound(s, 'craps', bet, 0, `Craps ${state.total}`)
        endRound()
      } else {
        point.textContent = `Ponto ${state.point}`
        point.className = 'point-badge'
        status.textContent = `Ponto ${state.point}. Lança outra vez antes de sair um 7.`
      }
    }, 900)
  }

  function endRound() {
    inRound = false
    state = newCraps()
    bar.setDisabled(false)
    bar.refresh()
    rollBtn.textContent = 'Nova ronda'
    point.className = 'point-badge'
  }

  rollBtn.addEventListener('click', roll)
  renderHistory()
  return {
    root: sh.root,
    destroy: () => s.casino.clearBets(),
  }
}

/* ------------------------------------------------------------------- crash */

const pct = (multiplier: number): string => `${multiplier.toFixed(2).replace('.', ',')}x`

function crashPanel(s: Session): PanelHandle {
  const sh = panel(s, 'Crash: Rocket Rush', 'O multiplicador sobe até ao crash. Levanta antes de explodir.')
  const stage = h('div', 'crash-stage')
  const multEl = h('div', 'crash-mult', '1,00x')
  const bar = h('div', 'crash-bar')
  const fill = h('i', 'crash-fill')
  bar.append(fill)
  const status = h('div', 'status', 'A aposta é feita antes do voo.')
  stage.append(multEl, bar, status)
  const history = h('div', 'history-strip')
  const recent: number[] = []
  const betBarEl = betBar(s, CONFIG.crash.maxBet, 10)
  const actions = h('div', 'actions')
  const startBtn = button('Apostar', 'btn primary')
  const cashBtn = button('Levantar', 'btn gold')
  actions.append(startBtn, cashBtn)
  sh.body.append(stage, history)
  sh.foot.append(betBarEl.root, actions)
  let running = false
  let bet = 0
  let crashAt = 2
  let started = 0
  let raf = 0

  function drawHistory() {
    history.replaceChildren()
    recent.slice(0, 8).forEach(m => history.append(h('span', `hist ${m >= 2 ? 'good' : 'bad'}`, pct(m))))
  }

  function setScreen(mult: number, state: 'idle' | 'running' | 'crashed') {
    s.casino.world.crashScreen.draw(mult, state, recent)
  }

  function tick() {
    if (!running) return
    const elapsed = (performance.now() - started) / 1000
    const mult = multiplierAt(elapsed)
    if (mult >= crashAt) {
      running = false
      multEl.textContent = pct(crashAt)
      multEl.className = 'crash-mult crashed'
      fill.style.width = '100%'
      status.textContent = `Crash a ${pct(crashAt)}. O foguete explodiu.`
      recent.unshift(crashAt)
      drawHistory()
      setScreen(crashAt, 'crashed')
      settleRound(s, 'crash', bet, 0, `Crash a ${pct(crashAt)}`)
      reset()
      return
    }
    multEl.textContent = pct(mult)
    multEl.className = 'crash-mult running'
    fill.style.width = `${Math.min(100, (mult / Math.max(2, crashAt)) * 100)}%`
    setScreen(mult, 'running')
    raf = requestAnimationFrame(tick)
  }

  function reset() {
    running = false
    cancelAnimationFrame(raf)
    startBtn.disabled = false
    startBtn.textContent = 'Nova ronda'
    cashBtn.disabled = true
    betBarEl.setDisabled(false)
    betBarEl.refresh()
  }

  function start() {
    if (running) return
    bet = betBarEl.get()
    if (bet < CONFIG.match.minBet) {
      s.toast('Escolhe uma aposta.', 'info')
      return
    }
    if (!s.match.placeBet(bet)) {
      s.toast('Saldo insuficiente para esta aposta.', 'lose')
      return
    }
    s.changed()
    s.casino.showBet('crash', bet)
    crashAt = crashPoint()
    running = true
    started = performance.now()
    startBtn.disabled = true
    cashBtn.disabled = false
    betBarEl.setDisabled(true)
    multEl.className = 'crash-mult running'
    status.textContent = 'Em voo — levanta antes do crash!'
    s.audio.play('whoosh')
    setScreen(1, 'running')
    raf = requestAnimationFrame(tick)
  }

  function cashOut() {
    if (!running) return
    running = false
    cancelAnimationFrame(raf)
    const mult = multiplierAt((performance.now() - started) / 1000)
    s.casino.showBet('crash', 0)
    multEl.textContent = pct(mult)
    multEl.className = 'crash-mult cashed'
    status.textContent = `Levantaste a ${pct(mult)}.`
    recent.unshift(mult)
    drawHistory()
    setScreen(mult, 'idle')
    s.audio.play('cash')
    settleRound(s, 'crash', bet, mult, `Cash out a ${pct(mult)}`)
    reset()
  }

  startBtn.addEventListener('click', start)
  cashBtn.addEventListener('click', cashOut)
  cashBtn.disabled = true
  drawHistory()
  setScreen(1, 'idle')
  return {
    root: sh.root,
    destroy: () => {
      running = false
      cancelAnimationFrame(raf)
      s.casino.clearBets()
      setScreen(1, 'idle')
    },
  }
}

/* --------------------------------------------------------- roda da fortuna */

function showPanel(s: Session): PanelHandle {
  const sh = panel(s, 'Roda da Fortuna', '24 segmentos, um jackpot de x15. O espetáculo é teu.')
  const wheel = h('div', 'segments')
  const segmentEls = WHEEL_SEGMENTS.map((seg, i) => {
    const el = h('span', 'segment', seg.multiplier === 0 ? '—' : seg.multiplier === 0.5 ? 'x0,5' : seg.multiplier === 15 ? 'JACKPOT' : `x${seg.multiplier}`)
    el.style.setProperty('--seg', seg.color)
    el.style.gridColumn = String((i % 12) + 1)
    wheel.append(el)
    return el
  })
  const result = h('div', 'status big', 'Gira a roda para tentar o x15.')
  const bar = betBar(s, CONFIG.wheel.maxBet, 25)
  const spinBtn = button('Girar a roda', 'btn primary big')
  sh.body.append(wheel, result)
  sh.foot.append(bar.root, spinBtn)
  let busy = false

  function spin() {
    if (busy) return
    const bet = bar.get()
    if (bet < CONFIG.match.minBet) {
      s.toast('Escolhe uma aposta.', 'info')
      return
    }
    if (!s.match.placeBet(bet)) {
      s.toast('Saldo insuficiente para esta aposta.', 'lose')
      return
    }
    busy = true
    bar.setDisabled(true)
    spinBtn.disabled = true
    s.changed()
    s.audio.play('spin')
    s.casino.showBet('show', bet)
    const props = s.casino.propsFor('show')
    props?.spinStageWheel(s.casino.world.showWheel)
    result.textContent = 'A roda está a girar…'
    segmentEls.forEach(el => el.classList.remove('is-win'))
    window.setTimeout(() => {
      const index = spinWheel()
      const multiplier = wheelMultiplier(index)
      const label = WHEEL_LABELS[String(multiplier)] ?? (multiplier === 0 ? 'Perde' : `x${multiplier}`)
      segmentEls[index]?.classList.add('is-win')
      result.textContent = multiplier === 15 ? 'JACKPOT! A roda parou no x15!' : `A roda parou em ${label}.`
      s.audio.play(multiplier > 1 ? 'coin' : 'stop')
      settleRound(s, 'show', bet, multiplier, `Roda da Fortuna — ${label}`, multiplier === 15)
      busy = false
      bar.setDisabled(false)
      spinBtn.disabled = false
      bar.refresh()
    }, 4200)
  }
  spinBtn.addEventListener('click', spin)
  return {
    root: sh.root,
    destroy: () => s.casino.clearBets(),
  }
}

/* ------------------------------------------------------------------- poker */

function pokerPanel(s: Session): PanelHandle {
  const sh = panel(s, 'Poker', 'Texas Hold’em a 3 lugares. Stacks iguais, sem side pots.')
  const tableEl = h('div', 'poker-table')
  const community = h('div', 'community')
  const potEl = h('div', 'pot', 'Pote $0')
  tableEl.append(community, potEl)
  const seats = [0, 1, 2].map(i => {
    const seat = h('div', `poker-seat seat-${i}`)
    const name = h('div', 'seat-name', i === 0 ? s.match.you.name : s.match.bots[i - 1]?.name ?? `Convidado ${i}`)
    const stack = h('div', 'seat-stack', '$0')
    const cards = h('div', 'cards')
    const bet = h('div', 'seat-bet', '')
    seat.append(name, cards, stack, bet)
    tableEl.append(seat)
    return { seat, name, stack, cards, bet }
  })
  const logEl = h('div', 'poker-log', 'Faz a tua aposta para entrar na mão.')
  const handEl = h('div', 'status', '')
  const bar = betBar(s, CONFIG.poker.handStack, CONFIG.poker.bigBlind * 2)
  const dealBtn = button('Comprar entrada e jogar', 'btn primary big')
  const actions = h('div', 'actions')
  const foldBtn = button('Desistir', 'btn')
  const callBtn = button('Igualar', 'btn')
  const raiseBtn = button('Subir', 'btn gold')
  actions.append(foldBtn, callBtn, raiseBtn)
  sh.body.append(tableEl, logEl, handEl)
  sh.foot.append(bar.root, dealBtn, actions)
  let state: PokerState | null = null
  let stack = 0
  let finished = false
  let timer = 0

  function clearTimer() {
    window.clearTimeout(timer)
  }

  function render() {
    if (!state) return
    const reveal = state.street === 'done'
    seats.forEach((view, i) => {
      const seat = state?.seats[i]
      if (!seat) return
      view.name.textContent = seat.name
      view.stack.textContent = `${formatMoney(seat.stack)}${seat.allIn ? ' · all-in' : ''}`
      view.bet.textContent = seat.folded ? 'Desistiu' : seat.bet > 0 ? `Aposta ${formatMoney(seat.bet)}` : ''
      view.cards.replaceChildren()
      seat.cards.forEach(card => {
        const hidden = i !== 0 && !reveal
        view.cards.append(cardEl(card, hidden))
      })
      view.seat.classList.toggle('is-active', state?.toAct === i && state?.street !== 'done')
      view.seat.classList.toggle('is-folded', seat.folded)
    })
    community.replaceChildren(...cardsRow(state.community).childNodes)
    potEl.textContent = `Pote ${formatMoney(state.pot)}`
    logEl.textContent = state.log.slice(-2).join(' · ')
    if (state.street === 'done') {
      handEl.textContent = state.winners.includes('you') ? 'Ganhaste o pote!' : 'Mão terminada.'
    } else if (state.toAct === 0) {
      handEl.textContent = 'É a tua vez.'
    } else {
      handEl.textContent = `${state.seats[state.toAct]?.name ?? 'Convidado'} está a decidir…`
    }
    const yourTurn = state.street !== 'done' && state.toAct === 0
    foldBtn.disabled = !yourTurn
    callBtn.disabled = !yourTurn
    raiseBtn.disabled = !yourTurn
    if (state.toAct === 0) {
      const call = callAmount(state, 0)
      callBtn.textContent = call > 0 ? `Igualar ${formatMoney(call)}` : 'Passar'
      const legal = legalRaise(state, 0)
      raiseBtn.textContent = legal.min < legal.max ? `Subir para ${formatMoney(legal.min)}` : 'Sem saldo para subir'
    }
    if (state.community.length >= 3 && state.seats[0].cards.length > 0) {
      const hand = bestHand([...state.seats[0].cards, ...state.community])
      handEl.textContent += ` · ${hand.name}`
    }
  }

  function finish() {
    if (!state || finished) return
    finished = true
    const payout = state.seats[0].stack
    const detail = state.log[state.log.length - 1] ?? 'Mão de poker'
    const multiplier = stack > 0 ? payout / stack : 0
    handEl.textContent = `${detail} · ${signed(payout - stack)}`
    settleRound(s, 'poker', stack, multiplier, detail, payout >= stack * 3)
    render()
    dealBtn.disabled = false
    dealBtn.textContent = 'Nova mão'
    bar.setDisabled(false)
    bar.refresh()
  }

  function botTurn() {
    if (!state) return
    if (state.street === 'done') {
      finish()
      return
    }
    if (state.toAct === 0) {
      render()
      return
    }
    clearTimer()
    timer = window.setTimeout(() => {
      if (!state) return
      const action = botAction(state, state.toAct)
      state = act(state, state.toAct, action.action, action.raiseTo)
      s.audio.play('card')
      render()
      botTurn()
    }, 650 + Math.random() * 450)
  }

  function playerAct(action: PokerAction) {
    if (!state || state.street === 'done' || state.toAct !== 0) return
    const raiseTo = action === 'raise' ? legalRaise(state, 0).min : 0
    state = act(state, 0, action, raiseTo)
    s.audio.play('chip')
    render()
    botTurn()
  }

  function deal() {
    if (state && state.street !== 'done') return
    const cost = Math.min(CONFIG.poker.handStack, Math.floor(s.match.you.balance))
    if (cost < CONFIG.poker.bigBlind * 2) {
      s.toast('Precisas de pelo menos $20 para jogar poker.', 'lose')
      return
    }
    if (!s.match.placeBet(cost)) {
      s.toast('Saldo insuficiente.', 'lose')
      return
    }
    stack = cost
    finished = false
    s.changed()
    state = createPoker([
      { id: 'you', name: s.match.you.name, stack: cost, isBot: false },
      { id: 'bot-0', name: s.match.bots[0]?.name ?? 'Convidado 1', stack: cost, isBot: true },
      { id: 'bot-1', name: s.match.bots[1]?.name ?? 'Convidado 2', stack: cost, isBot: true },
    ])
    logEl.textContent = `Entrada de ${formatMoney(cost)}.`
    s.audio.play('card')
    bar.setDisabled(true)
    dealBtn.disabled = true
    render()
    botTurn()
  }

  foldBtn.addEventListener('click', () => playerAct('fold'))
  callBtn.addEventListener('click', () => playerAct('call'))
  raiseBtn.addEventListener('click', () => playerAct('raise'))
  dealBtn.addEventListener('click', deal)
  foldBtn.disabled = true
  callBtn.disabled = true
  raiseBtn.disabled = true
  return {
    root: sh.root,
    destroy: () => {
      clearTimer()
      s.casino.propsFor('poker')?.clearCards()
    },
  }
}

/* --------------------------------------------------------------- dispatcher */

export function createPanel(game: GameId, session: Session): PanelHandle {
  switch (game) {
    case 'slots': return slotsPanel(session)
    case 'roulette': return roulettePanel(session)
    case 'blackjack': return blackjackPanel(session)
    case 'baccarat': return baccaratPanel(session)
    case 'craps': return crapsPanel(session)
    case 'crash': return crashPanel(session)
    case 'show': return showPanel(session)
    case 'poker': return pokerPanel(session)
  }
}
