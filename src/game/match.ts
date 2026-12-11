import { HISTORY_SIZE, type BetRecord, type BotSnapshot, type SavedProgress, type Stats, defaultStats } from '../engine/save'
import { CONFIG } from './config'
import { createPlayer, debit, formatMoney, rankPlayers, settle, winnerOf, type CasinoPlayer } from './rules'

/** Simulated casino guests: name, suit colour and a short personality used by the chat. */
export const BOT_PROFILES = [
  { name: 'Vera Lux', color: 0, suit: '#7c3fd4' },
  { name: 'Rui Milhões', color: 1, suit: '#2e66d8' },
  { name: 'Sofia Bluff', color: 2, suit: '#cf2b3f' },
  { name: 'Tomás High Roller', color: 3, suit: '#1f9b56' },
  { name: 'Íris Neon', color: 4, suit: '#ef8a1c' },
  { name: 'Mestre João', color: 5, suit: '#d4af37' },
  { name: 'Carla Sorte', color: 6, suit: '#f2f1ec' },
] as const

export type BotAgent = CasinoPlayer & { suit: string; timer: number }

export type MatchEvent = { type: 'chat'; bot: string; text: string } | { type: 'bigwin'; bot: string; amount: number }

const BOT_LINES_WIN = ['Boa! Esta mesa paga bem.', 'Estou numa maré de sorte!', 'Mais uma para a coleção.', 'O casino que se cuide!', 'Isto é que foi uma jogada!']
const BOT_LINES_LOSE = ['A sorte não está comigo hoje.', 'Mais uma volta à roleta...', 'O banco levou a melhor.', 'Vamos tentar outra mesa.', 'Paciência, amanhã há mais.']
const BOT_LINES_IDLE = ['Alguém viu o prémio das slots?', 'Este ambiente é incrível.', 'Quem vai até ao milhão primeiro?', 'Boa sorte a todos!', 'Já experimentaram a Roda da Fortuna?']

/** One simulated bot round: mostly losses with occasional big multipliers (~92% RTP). */
export function botOutcome(rng: () => number = Math.random): number {
  const r = rng()
  if (r < 0.74) return 0
  if (r < 0.89) return 2
  if (r < 0.95) return 3
  if (r < 0.99) return 6
  return 20
}

export type MatchOptions = { playerName: string; botCount: number; restored?: SavedProgress | null }

/**
 * The live match: the player plus simulated guests, the shared leaderboard, statistics and bet
 * history. Bots play on their own timers; every change bumps `version` so the UI can refresh.
 */
export class Match {
  readonly target = CONFIG.match.target
  players: CasinoPlayer[] = []
  bots: BotAgent[] = []
  stats: Stats = defaultStats()
  history: BetRecord[] = []
  startedAt = Date.now()
  elapsed = 0
  winnerId: string | null = null
  version = 0
  private recordId = 1
  private rng: () => number = Math.random
  private events: MatchEvent[] = []

  constructor(private readonly options: MatchOptions) {
    const restored = options.restored
    const you = createPlayer('you', options.playerName, restored?.balance ?? CONFIG.match.startBalance, false, 7)
    const count = Math.max(CONFIG.bots.min, Math.min(CONFIG.bots.max, options.botCount))
    const snapshots = restored?.bots ?? []
    this.bots = Array.from({ length: count }, (_, i) => {
      const profile = BOT_PROFILES[i % BOT_PROFILES.length]
      const snap: BotSnapshot | undefined = snapshots[i]
      return {
        ...createPlayer(`bot-${i}`, snap?.name ?? profile.name, snap?.balance ?? CONFIG.match.startBalance, true, profile.color),
        biggestWin: snap?.biggestWin ?? 0,
        suit: profile.suit,
        timer: 2 + Math.random() * 8,
      }
    })
    this.players = [you, ...this.bots]
    if (restored) {
      this.stats = { ...restored.stats }
      this.history = [...restored.history]
      this.startedAt = restored.startedAt || Date.now()
      this.elapsed = restored.elapsed
      this.recordId = Math.max(1, ...this.history.map(h => h.id + 1))
    }
  }

  get you(): CasinoPlayer {
    return this.players[0]
  }

  get progress(): number {
    return Math.min(1, this.you.balance / this.target)
  }

  ranking(): CasinoPlayer[] {
    return rankPlayers(this.players)
  }

  /** Position of the player in the ranking (1-based). */
  rankOf(id: string): number {
    return this.ranking().findIndex(p => p.id === id) + 1
  }

  /** Deduct a stake. Returns false when the player cannot afford it. */
  placeBet(bet: number): boolean {
    const amount = Math.floor(bet)
    if (amount < CONFIG.match.minBet || amount > this.you.balance) return false
    this.players[0] = debit(this.you, amount)
    this.version += 1
    return true
  }

  /** Credit a payout and record the round. `multiplier` is the total return (0 lose, 1 push, 2 win). */
  resolveBet(game: string, bet: number, multiplier: number, detail: string): { payout: number; profit: number; bigWin: boolean; winner: CasinoPlayer | null } {
    const payout = Math.round(bet * multiplier)
    const profit = payout - bet
    this.players[0] = settle(this.you, bet, multiplier)
    this.stats = {
      wins: this.stats.wins + (profit > 0 ? 1 : 0),
      losses: this.stats.losses + (profit < 0 ? 1 : 0),
      pushes: this.stats.pushes + (profit === 0 ? 1 : 0),
      wagered: this.stats.wagered + bet,
      won: this.stats.won + payout,
      biggestWin: Math.max(this.stats.biggestWin, profit > 0 ? profit : 0),
      rounds: this.stats.rounds + 1,
    }
    this.history = [{ id: this.recordId++, game, bet, payout, profit, detail: detail.slice(0, 80), at: Date.now() }, ...this.history].slice(0, HISTORY_SIZE)
    const bigWin = profit >= 250 || (bet > 0 && profit >= bet * 10)
    const winner = winnerOf(this.players, this.target)
    if (winner) this.winnerId = winner.id
    this.version += 1
    return { payout, profit, bigWin, winner }
  }

  /** Courtesy bonus when the player is broke. */
  canTakeCourtesy(): boolean {
    return this.you.balance < 5 && this.elapsed >= CONFIG.match.courtesyCooldown
  }

  takeCourtesy(): void {
    if (!this.canTakeCourtesy()) return
    this.players[0] = { ...this.you, balance: this.you.balance + CONFIG.match.courtesy }
    this.version += 1
  }

  /** Advance the clock and run the bots' simulated rounds. */
  tick(dt: number): MatchEvent[] {
    if (this.winnerId) return []
    this.elapsed += dt
    this.events = []
    for (const bot of this.bots) {
      bot.timer -= dt
      if (bot.timer > 0) continue
      const [min, max] = CONFIG.bots.playEvery
      bot.timer = min + Math.random() * (max - min)
      const [sMin, sMax] = CONFIG.bots.stake
      const bet = Math.max(5, Math.floor(bot.balance * (sMin + Math.random() * (sMax - sMin))))
      if (bet > bot.balance || bot.balance < 10) {
        bot.balance += CONFIG.match.courtesy
        continue
      }
      const multiplier = botOutcome(this.rng)
      const payout = Math.round(bet * multiplier)
      const profit = payout - bet
      bot.balance += payout - bet
      bot.biggestWin = Math.max(bot.biggestWin, profit > 0 ? profit : 0)
      if (profit >= 200) this.events.push({ type: 'chat', bot: bot.name, text: `${formatMoney(profit)} de lucro! ${BOT_LINES_WIN[Math.floor(Math.random() * BOT_LINES_WIN.length)]}` })
      else if (multiplier === 0 && Math.random() < 0.06) this.events.push({ type: 'chat', bot: bot.name, text: BOT_LINES_LOSE[Math.floor(Math.random() * BOT_LINES_LOSE.length)] })
      if (profit >= 1000) this.events.push({ type: 'bigwin', bot: bot.name, amount: profit })
      this.version += 1
      const winner = winnerOf(this.players, this.target)
      if (winner) {
        this.winnerId = winner.id
        break
      }
    }
    if (Math.random() < dt / 40) {
      const bot = this.bots[Math.floor(Math.random() * this.bots.length)]
      this.events.push({ type: 'chat', bot: bot.name, text: BOT_LINES_IDLE[Math.floor(Math.random() * BOT_LINES_IDLE.length)] })
    }
    return this.events
  }

  /** Friendly reply from a random bot to a player chat message. */
  botReply(message: string): string {
    const text = message.toLowerCase()
    const bot = this.bots[Math.floor(Math.random() * this.bots.length)]
    let reply: string
    if (/ol[aá]|boas|oi\b|hey/.test(text)) reply = `Olá, ${this.you.name}! Boa sorte nas mesas.`
    else if (/sorte|ganhar|vamos|força/.test(text)) reply = 'A sorte sorri a quem arrisca. Boa sorte!'
    else if (/roleta|roda/.test(text)) reply = 'A roleta está a pagar bem hoje. Experimenta o vermelho!'
    else if (/slots|máquina/.test(text)) reply = 'As slots têm um jackpot de 50x. Eu já vi cair!'
    else if (/poker|cartas/.test(text)) reply = 'No poker, paciência vale mais do que coragem.'
    else if (/milh[aã]o|vencer/.test(text)) reply = 'O milhão não se ganha a dormir. Vai lá!'
    else if (/\?$/.test(text.trim())) reply = 'Boa pergunta. Eu aposto na Roda da Fortuna!'
    else reply = 'Interessante! Vemo-nos por aí.'
    return `${bot.name}: ${reply}`
  }

  toSave(): SavedProgress {
    return {
      balance: this.you.balance,
      stats: { ...this.stats },
      history: this.history,
      bots: this.bots.map(b => ({ id: b.id, name: b.name, balance: b.balance, biggestWin: b.biggestWin, color: b.color })),
      startedAt: this.startedAt,
      elapsed: this.elapsed,
    }
  }

  get roomPlayerCount(): number {
    return Math.max(2, Math.min(this.options.botCount + 1, 8))
  }
}
