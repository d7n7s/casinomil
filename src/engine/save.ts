/**
 * Versioned local save for the casino: settings, character appearance, room defaults and the
 * current match (balance, statistics, bet history, bot standings). Corrupt or foreign data falls
 * back to defaults instead of crashing.
 */
export type Quality = 'low' | 'medium' | 'high'
export type HatStyle = 'none' | 'fedora' | 'crown' | 'visor'

export type Appearance = {
  /** Suit colour (hex). */
  suit: string
  /** Skin tone (hex). */
  skin: string
  hat: HatStyle
  /** Accent colour for tie/trim (hex). */
  accent: string
}

export type BetRecord = {
  id: number
  game: string
  bet: number
  payout: number
  profit: number
  detail: string
  at: number
}

export type Stats = {
  wins: number
  losses: number
  pushes: number
  wagered: number
  won: number
  biggestWin: number
  rounds: number
}

export type BotSnapshot = {
  id: string
  name: string
  balance: number
  biggestWin: number
  color: number
}

export type SavedProgress = {
  balance: number
  stats: Stats
  history: BetRecord[]
  bots: BotSnapshot[]
  startedAt: number
  elapsed: number
}

export type SaveData = {
  version: 2
  playerName: string
  masterVolume: number
  musicVolume: number
  sfxVolume: number
  muted: boolean
  customMusicVolume: number
  customMusicEnabled: boolean
  customMusicName: string
  sensitivity: number
  invertY: boolean
  quality: Quality
  reducedMotion: boolean
  roomName: string
  maxPlayers: number
  appearance: Appearance
  progress: SavedProgress | null
}

export const SAVE_KEY = 'casinomil.save'
export const HISTORY_SIZE = 80
export const DEFAULT_APPEARANCE: Appearance = { suit: '#232a3d', skin: '#e7b48c', hat: 'none', accent: '#d4af37' }

export function defaultSave(): SaveData {
  return {
    version: 2,
    playerName: 'Jogador',
    masterVolume: 0.85,
    musicVolume: 0.6,
    sfxVolume: 0.85,
    muted: false,
    customMusicVolume: 0.8,
    customMusicEnabled: true,
    customMusicName: '',
    sensitivity: 1,
    invertY: false,
    quality: 'high',
    reducedMotion: false,
    roomName: 'Mesa do Dinis',
    maxPlayers: 4,
    appearance: { ...DEFAULT_APPEARANCE },
    progress: null,
  }
}

const clamp01 = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback)
const num = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
const hex = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback)
const text = (v: unknown, fallback: string, max = 20) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback)

export function defaultStats(): Stats {
  return { wins: 0, losses: 0, pushes: 0, wagered: 0, won: 0, biggestWin: 0, rounds: 0 }
}

function parseRecord(raw: unknown): BetRecord | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.game !== 'string' || !Number.isFinite(r.bet) || !Number.isFinite(r.payout)) return null
  return {
    id: Number.isFinite(r.id) ? Number(r.id) : 0,
    game: r.game.slice(0, 24),
    bet: Math.max(0, Math.floor(Number(r.bet))),
    payout: Math.max(0, Number(r.payout)),
    profit: Number.isFinite(r.profit) ? Number(r.profit) : 0,
    detail: typeof r.detail === 'string' ? r.detail.slice(0, 80) : '',
    at: Number.isFinite(r.at) ? Number(r.at) : 0,
  }
}

function parseProgress(raw: unknown): SavedProgress | null {
  if (!raw || typeof raw !== 'object') return null
  const p = raw as Record<string, unknown>
  if (!Number.isFinite(p.balance)) return null
  const s = (p.stats ?? {}) as Record<string, unknown>
  const history = Array.isArray(p.history) ? p.history.map(parseRecord).filter((x): x is BetRecord => !!x).slice(0, HISTORY_SIZE) : []
  const bots = Array.isArray(p.bots)
    ? p.bots
        .filter((b): b is Record<string, unknown> => !!b && typeof b === 'object' && typeof (b as Record<string, unknown>).name === 'string')
        .map(b => ({
          id: typeof b.id === 'string' ? b.id : 'bot',
          name: String(b.name).slice(0, 20),
          balance: num(b.balance, 1000, 0, 1e12),
          biggestWin: num(b.biggestWin, 0, 0, 1e12),
          color: num(b.color, 0, 0, 15),
        }))
        .slice(0, 12)
    : []
  return {
    balance: Math.max(0, Math.floor(Number(p.balance))),
    stats: {
      wins: Math.max(0, Math.floor(num(s.wins, 0, 0, 1e9))),
      losses: Math.max(0, Math.floor(num(s.losses, 0, 0, 1e9))),
      pushes: Math.max(0, Math.floor(num(s.pushes, 0, 0, 1e9))),
      wagered: Math.max(0, num(s.wagered, 0, 0, 1e12)),
      won: Math.max(0, num(s.won, 0, 0, 1e12)),
      biggestWin: Math.max(0, num(s.biggestWin, 0, 0, 1e12)),
      rounds: Math.max(0, Math.floor(num(s.rounds, 0, 0, 1e9))),
    },
    history,
    bots,
    startedAt: num(p.startedAt, Date.now(), 0, 8.64e15),
    elapsed: Math.max(0, num(p.elapsed, 0, 0, 1e9)),
  }
}

/** Parse untrusted stored JSON into a valid SaveData (pure; unit tested). */
export function parseSave(raw: string | null): SaveData {
  const base = defaultSave()
  if (!raw) return base
  let data: Record<string, unknown>
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base
    data = parsed as Record<string, unknown>
  } catch {
    return base
  }
  if (data.version !== 2) return base
  const a = (data.appearance ?? {}) as Record<string, unknown>
  const hat = a.hat === 'fedora' || a.hat === 'crown' || a.hat === 'visor' ? a.hat : 'none'
  return {
    version: 2,
    playerName: text(data.playerName, base.playerName, 18),
    masterVolume: clamp01(data.masterVolume, base.masterVolume),
    musicVolume: clamp01(data.musicVolume, base.musicVolume),
    sfxVolume: clamp01(data.sfxVolume, base.sfxVolume),
    muted: data.muted === true,
    customMusicVolume: clamp01(data.customMusicVolume, base.customMusicVolume),
    customMusicEnabled: data.customMusicEnabled !== false,
    customMusicName: text(data.customMusicName, '', 80),
    sensitivity: num(data.sensitivity, base.sensitivity, 0.2, 3),
    invertY: data.invertY === true,
    quality: data.quality === 'low' || data.quality === 'medium' || data.quality === 'high' ? data.quality : base.quality,
    reducedMotion: data.reducedMotion === true,
    roomName: text(data.roomName, base.roomName, 24),
    maxPlayers: Math.round(num(data.maxPlayers, base.maxPlayers, 2, 8)),
    appearance: {
      suit: hex(a.suit, base.appearance.suit),
      skin: hex(a.skin, base.appearance.skin),
      hat,
      accent: hex(a.accent, base.appearance.accent),
    },
    progress: parseProgress(data.progress),
  }
}

export class SaveStore {
  data: SaveData

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage) {
    let raw: string | null = null
    try {
      raw = this.storage?.getItem(SAVE_KEY) ?? null
    } catch {
      raw = null
    }
    this.data = parseSave(raw)
  }

  update(patch: Partial<SaveData>): void {
    this.data = { ...this.data, ...patch }
    try {
      this.storage?.setItem(SAVE_KEY, JSON.stringify(this.data))
    } catch {
      // Private browsing or quota: the game keeps working with in-memory settings.
    }
  }
}
