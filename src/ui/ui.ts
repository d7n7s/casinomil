import type { Audio } from '../engine/audio'
import type { Appearance, HatStyle, SaveData, SaveStore } from '../engine/save'
import type { Match } from '../game/match'
import type { Casino } from '../game/casino'
import { formatMoney } from '../game/rules'
import type { GameId, Interactable } from '../game/world'
import { button, h, signed } from './dom'
import { createPanel, type PanelHandle, type Session } from './panels'

export type Screen = 'boot' | 'title' | 'lobby' | 'room' | 'hud' | 'pause' | 'settings' | 'ranking' | 'history' | 'help' | 'game' | 'victory'

export type UiCallbacks = {
  match: () => Match
  casino: () => Casino
  createRoom: (name: string, maxPlayers: number, restore: boolean) => Match
  startMatch: () => void
  resume: () => void
  pause: () => void
  quitToLobby: () => void
  restart: () => void
  closeGame: () => void
  settings: (patch: Partial<SaveData>) => void
  appearance: (appearance: Appearance) => void
  loadMusic: (file: File) => Promise<boolean>
  playCustom: () => void
  emote: (index: number) => void
  chat: (text: string) => string | null
}

const GAME_NAMES: Record<string, string> = {
  slots: 'Slots',
  roulette: 'Roleta',
  blackjack: 'Blackjack',
  baccarat: 'Bacará',
  craps: 'Craps',
  crash: 'Crash',
  show: 'Roda da Fortuna',
  poker: 'Poker',
}

const EMOTES = [
  { icon: '👏', label: 'Aplauso' },
  { icon: '😂', label: 'Riso' },
  { icon: '🎉', label: 'Festa' },
  { icon: '😎', label: 'Confiança' },
]

/** All menus, the HUD and the game panels. Pure DOM on top of the 3D scene. */
export class Ui {
  screen: Screen = 'boot'
  private readonly menu = h('div', 'menu-layer')
  private readonly hud = h('div', 'hud')
  private readonly modal = h('div', 'modal-layer')
  private readonly panelLayer = h('div', 'panel-layer')
  private readonly toastLayer = h('div', 'toasts')
  private readonly balanceEl = h('strong', 'balance-value', '$1.000')
  private readonly progressEl = h('i', 'progress-fill')
  private readonly progressText = h('small', 'progress-text', '0% do milhão')
  private readonly rankEl = h('button', 'rank-pill', '#1')
  private readonly promptEl = h('button', 'prompt')
  private readonly chatList = h('div', 'chat-list')
  private readonly chatInput = h('input', 'chat-input')
  private readonly bootFill = h('i', 'boot-fill')
  private panel?: PanelHandle
  private currentTarget: Interactable | null = null
  private celebrateEl: HTMLElement | null = null
  private roomTimers: number[] = []
  private hudTimer = 0
  private modalTimer = 0

  constructor(private readonly save: SaveStore, private readonly audio: Audio, private readonly cb: UiCallbacks) {
    const root = document.getElementById('ui')!
    root.append(this.menu, this.hud, this.modal, this.panelLayer, this.toastLayer)
    this.buildHud()
    this.showBoot(0)
  }

  /* --------------------------------------------------------------- boot */

  showBoot(progress: number): void {
    this.screen = 'boot'
    this.menu.className = 'menu-layer is-visible'
    this.menu.replaceChildren()
    const card = h('div', 'boot')
    card.append(h('div', 'crest', '♠'), h('h1', 'boot-title', 'CASINO MILIONÁRIO'), h('p', 'boot-sub', 'A preparar o salão, as mesas e as fichas…'))
    const bar = h('div', 'boot-bar')
    bar.append(this.bootFill)
    card.append(bar)
    this.menu.append(card)
    this.setBootProgress(progress)
  }

  setBootProgress(progress: number): void {
    this.bootFill.style.width = `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`
  }

  /* -------------------------------------------------------------- title */

  showTitle(): void {
    this.screen = 'title'
    this.hideHud()
    this.menu.className = 'menu-layer is-visible'
    this.menu.replaceChildren()
    const wrap = h('div', 'title-screen')
    const logo = h('div', 'title-logo')
    logo.append(
      h('span', 'kicker', 'O casino mais exclusivo da cidade'),
      h('h1', '', 'CASINO'),
      h('h1', 'gold', 'MILIONÁRIO'),
      h('p', 'tagline', 'Começas com $1.000. O primeiro a chegar ao milhão leva a glória. Slots, roleta, poker, blackjack, bacará, craps, crash e a Roda da Fortuna.'),
    )
    const actions = h('div', 'title-actions')
    if (this.save.data.progress) actions.append(button('Continuar a partida', 'btn gold big', () => this.continueGame()))
    actions.append(
      button('Entrar no casino', 'btn primary big', () => this.showLobby()),
      button('Como jogar', 'btn ghost', () => this.openHelp()),
    )
    const foot = h('div', 'title-foot')
    foot.append(h('span', '', '8 jogos'), h('span', '', 'Fichas 3D'), h('span', '', 'Música personalizada'), h('span', '', 'Progresso guardado'))
    wrap.append(logo, actions, foot)
    this.menu.append(wrap)
  }

  private continueGame(): void {
    this.cb.createRoom(this.save.data.roomName, this.save.data.maxPlayers, true)
    this.cb.startMatch()
    this.showHud()
  }

  /* -------------------------------------------------------------- lobby */

  showLobby(): void {
    this.screen = 'lobby'
    this.hideHud()
    this.menu.className = 'menu-layer is-visible'
    this.menu.replaceChildren()
    const wrap = h('div', 'lobby')
    const head = h('div', 'lobby-head')
    head.append(h('h1', '', 'Lobby'), button('Voltar', 'btn ghost small', () => this.showTitle()))
    const grid = h('div', 'lobby-grid')
    const form = h('form', 'card room-form')
    form.append(h('h2', '', 'Criar mesa'))
    const nameInput = h('input', 'field')
    nameInput.value = this.save.data.roomName
    nameInput.maxLength = 24
    const maxSelect = h('select', 'field')
    for (let n = 2; n <= 8; n += 1) {
      const opt = h('option', '', `${n} jogadores`)
      opt.value = String(n)
      if (n === this.save.data.maxPlayers) opt.selected = true
      maxSelect.append(opt)
    }
    const labelName = h('label', 'field-row', 'Nome da mesa')
    labelName.append(nameInput)
    const labelMax = h('label', 'field-row', 'Máximo de jogadores')
    labelMax.append(maxSelect)
    const submit = h('button', 'btn primary', 'Criar mesa e entrar')
    submit.type = 'submit'
    form.append(labelName, labelMax, h('p', 'hint', 'Tu és o dono da mesa. Os convidados simulados entram assim que abrires a sala; começas com $1.000 e o primeiro a chegar ao milhão vence.'), submit)
    form.addEventListener('submit', e => {
      e.preventDefault()
      const name = nameInput.value.trim() || 'Mesa do Casino'
      const max = Number(maxSelect.value)
      this.cb.settings({ roomName: name, maxPlayers: max })
      this.enterRoom(name, max, false)
    })
    const current = h('div', 'card room-card')
    current.append(h('h2', '', this.save.data.roomName))
    current.append(h('p', 'muted', `Máximo ${this.save.data.maxPlayers} jogadores · ${this.cb.match().bots.length} convidados à espera`))
    current.append(h('p', 'hint', 'Uma mesa privada, só com convidados simulados. Sem contas, sem esperas.'))
    current.append(button('Entrar na minha mesa', 'btn gold', () => this.enterRoom(this.save.data.roomName, this.save.data.maxPlayers, false)))
    grid.append(form, current)
    wrap.append(head, grid)
    this.menu.append(wrap)
  }

  private enterRoom(name: string, maxPlayers: number, restore: boolean): void {
    this.cb.createRoom(name, maxPlayers, restore)
    this.showRoom(name, maxPlayers)
  }

  showRoom(name: string, maxPlayers: number): void {
    this.screen = 'room'
    this.clearRoomTimers()
    this.hideHud()
    this.menu.className = 'menu-layer is-visible'
    this.menu.replaceChildren()
    const match = this.cb.match()
    const wrap = h('div', 'room')
    const head = h('div', 'room-head')
    head.append(h('span', 'kicker', 'Sala privada'), h('h1', '', name), h('p', 'muted', `Dono: ${match.you.name} · máximo ${maxPlayers} jogadores`))
    const list = h('ul', 'player-list')
    const you = h('li', 'player-row is-you')
    you.append(h('span', 'avatar', '♠'), h('strong', '', match.you.name), h('span', 'tag', 'Dono'), h('span', 'money', formatMoney(match.you.balance)))
    list.append(you)
    const botRows = match.bots.map(bot => {
      const row = h('li', 'player-row is-pending')
      row.append(h('span', 'avatar', '·'), h('strong', '', bot.name), h('span', 'tag', 'A entrar…'), h('span', 'money', '—'))
      list.append(row)
      return row
    })
    const status = h('p', 'room-status', 'À espera dos convidados…')
    const startBtn = button('Começar a partida', 'btn primary big')
    startBtn.disabled = true
    startBtn.addEventListener('click', () => {
      this.cb.startMatch()
      this.showHud()
    })
    const actions = h('div', 'actions')
    actions.append(startBtn, button('Voltar ao lobby', 'btn ghost', () => this.showLobby()))
    wrap.append(head, list, status, actions)
    this.menu.append(wrap)
    botRows.forEach((row, i) => {
      const timer = window.setTimeout(() => {
        row.classList.remove('is-pending')
        row.classList.add('is-ready')
        row.replaceChildren(h('span', 'avatar', '♣'), h('strong', '', match.bots[i].name), h('span', 'tag', 'Pronto'), h('span', 'money', formatMoney(match.bots[i].balance)))
        if (i === botRows.length - 1) {
          status.textContent = 'Sala completa. O dono pode começar a partida.'
          startBtn.disabled = false
        }
      }, 500 + i * 420)
      this.roomTimers.push(timer)
    })
    if (botRows.length === 0) {
      status.textContent = 'Sala pronta.'
      startBtn.disabled = false
    }
  }

  private clearRoomTimers(): void {
    for (const t of this.roomTimers) window.clearTimeout(t)
    this.roomTimers = []
  }

  /* ---------------------------------------------------------------- hud */

  private buildHud(): void {
    this.hud.className = 'hud'
    const top = h('div', 'hud-top')
    const brand = h('div', 'hud-brand')
    brand.append(h('span', 'hud-crest', '♠'), h('div', '', 'CASINO MILIONÁRIO'))
    const balance = h('div', 'balance-card')
    balance.append(h('span', 'balance-label', 'Saldo'), this.balanceEl)
    const bar = h('div', 'progress')
    bar.append(this.progressEl)
    balance.append(bar, this.progressText)
    this.rankEl.addEventListener('click', () => this.openRanking())
    const tools = h('div', 'hud-tools')
    tools.append(
      this.rankEl,
      button('🏆', 'icon-btn', () => this.openRanking()),
      button('📜', 'icon-btn', () => this.openHistory()),
      button('?', 'icon-btn', () => this.openHelp()),
      button('⏸', 'icon-btn', () => this.cb.pause()),
    )
    top.append(brand, balance, tools)
    this.hud.append(top)

    const bottom = h('div', 'hud-bottom')
    const chat = h('div', 'chat')
    chat.append(h('div', 'chat-title', 'Chat do salão'), this.chatList)
    const form = h('form', 'chat-form')
    this.chatInput.placeholder = 'Diz olá aos convidados…'
    this.chatInput.maxLength = 90
    const send = h('button', 'btn small', 'Enviar')
    send.type = 'submit'
    form.append(this.chatInput, send)
    form.addEventListener('submit', e => {
      e.preventDefault()
      const text = this.chatInput.value.trim()
      if (!text) return
      this.chatInput.value = ''
      this.addChat(this.cb.match().you.name, text, 'you')
      const reply = this.cb.chat(text)
      if (reply) window.setTimeout(() => this.addChat('', reply, 'bot'), 900)
    })
    chat.append(form)
    const emotes = h('div', 'emotes')
    EMOTES.forEach((emote, i) => {
      const b = button(emote.icon, 'emote')
      b.title = emote.label
      b.addEventListener('click', () => {
        this.cb.emote(i)
        this.addChat(this.cb.match().you.name, `${emote.label}! ${emote.icon}`, 'you')
      })
      emotes.append(b)
    })
    bottom.append(chat, emotes)
    this.hud.append(bottom, this.promptEl)
    this.promptEl.addEventListener('click', () => this.openCurrent())
    this.hud.classList.remove('is-visible')
    this.addChat('Vera Lux', 'Bem-vindo ao Casino Milionário! Boa sorte nas mesas.', 'bot')
  }

  private hideHud(): void {
    this.hud.classList.remove('is-visible')
    this.promptEl.classList.remove('is-visible')
  }

  showHud(): void {
    this.screen = 'hud'
    this.menu.className = 'menu-layer'
    this.hud.classList.add('is-visible')
    this.updateHud()
  }

  updateHud(): void {
    const match = this.cb.match()
    this.balanceEl.textContent = formatMoney(match.you.balance)
    const progress = Math.min(1, match.you.balance / match.target)
    this.progressEl.style.width = `${(progress * 100).toFixed(1)}%`
    this.progressText.textContent = `${(progress * 100).toFixed(progress < 0.1 ? 1 : 0)}% do milhão`
    this.rankEl.textContent = `#${match.rankOf('you')}`
    this.rankEl.title = 'Ranking em tempo real'
  }

  setPrompt(target: Interactable | null): void {
    this.currentTarget = target
    if (!target) {
      this.promptEl.classList.remove('is-visible')
      return
    }
    this.promptEl.replaceChildren()
    this.promptEl.append(h('span', 'key', 'E'), h('span', 'prompt-text', `Jogar ${GAME_NAMES[target.game] ?? target.title}`), h('span', 'prompt-sub', target.subtitle))
    this.promptEl.classList.add('is-visible')
  }

  private openCurrent(): void {
    if (this.currentTarget) this.openGame(this.currentTarget)
  }

  /* -------------------------------------------------------------- panels */

  openGame(target: Interactable): void {
    this.closePanel()
    const slotIndex = target.id.startsWith('slots-') ? Number(target.id.split('-')[1]) || 0 : 0
    const session: Session = {
      match: this.cb.match(),
      casino: this.cb.casino(),
      audio: this.audio,
      slotIndex,
      close: () => this.closePanel(),
      toast: (text, kind) => this.toast(text, kind),
      celebrate: (profit, detail, jackpot) => this.celebrate(profit, detail, jackpot),
      changed: () => this.updateHud(),
    }
    this.panel = createPanel(target.game, session)
    this.panelLayer.replaceChildren(this.panel.root)
    this.panelLayer.classList.add('is-visible')
    this.hud.classList.add('is-playing')
    this.promptEl.classList.remove('is-visible')
    this.cb.casino().focus(target)
    this.screen = 'game'
  }

  closePanel(): void {
    if (!this.panel) return
    this.panel.destroy()
    this.panel = undefined
    this.panelLayer.classList.remove('is-visible')
    this.panelLayer.replaceChildren()
    this.hud.classList.remove('is-playing')
    this.cb.closeGame()
    this.screen = 'hud'
    this.updateHud()
  }

  get gameOpen(): boolean {
    return !!this.panel
  }

  /* --------------------------------------------------------------- pause */

  private openModal(build: (body: HTMLElement) => void): void {
    this.modal.replaceChildren()
    const scrim = h('div', 'modal-scrim')
    scrim.addEventListener('click', () => this.closeModal())
    const card = h('div', 'modal')
    build(card)
    this.modal.append(scrim, card)
    this.modal.classList.add('is-visible')
    window.clearInterval(this.modalTimer)
    this.modalTimer = window.setInterval(() => {
      if (this.screen === 'ranking') this.openRanking(true)
      if (this.screen === 'history') this.openHistory(true)
    }, 800)
  }

  closeModal(): void {
    this.modal.classList.remove('is-visible')
    this.modal.replaceChildren()
    window.clearInterval(this.modalTimer)
    if (this.screen !== 'hud' && this.screen !== 'game') this.screen = 'hud'
  }

  showPause(): void {
    if (this.screen === 'game') return
    this.screen = 'pause'
    this.openModal(card => {
      card.append(h('h2', '', 'Pausa'), h('p', 'muted', 'O casino espera por ti.'))
      const list = h('div', 'pause-actions')
      list.append(
        button('Continuar', 'btn primary', () => {
          this.closeModal()
          this.screen = 'hud'
          this.cb.resume()
        }),
        button('Definições', 'btn', () => this.openSettings()),
        button('Ranking', 'btn', () => this.openRanking()),
        button('Histórico de apostas', 'btn', () => this.openHistory()),
        button('Como jogar', 'btn', () => this.openHelp()),
        button('Sair para o lobby', 'btn ghost', () => {
          this.closeModal()
          this.cb.quitToLobby()
          this.showLobby()
        }),
      )
      card.append(list)
    })
  }

  private header(card: HTMLElement, title: string): void {
    const head = h('div', 'modal-head')
    head.append(h('h2', '', title), button('✕', 'icon-btn', () => this.closeModal()))
    card.append(head)
  }

  /* ------------------------------------------------------------ settings */

  openSettings(): void {
    this.screen = 'settings'
    const data = this.save.data
    this.openModal(card => {
      this.header(card, 'Definições')
      const body = h('div', 'settings')
      body.append(this.section('Som'))
      body.append(
        this.slider('Volume geral', data.masterVolume, v => this.cb.settings({ masterVolume: v })),
        this.slider('Música ambiente', data.musicVolume, v => this.cb.settings({ musicVolume: v })),
        this.slider('Efeitos sonoros', data.sfxVolume, v => this.cb.settings({ sfxVolume: v })),
        this.toggle('Silenciar tudo', data.muted, v => this.cb.settings({ muted: v })),
      )
      body.append(this.section('Música personalizada'))
      body.append(h('p', 'hint', 'Toca só para ti nas grandes vitórias: blackjack, jackpots, boas mãos de poker e apostas altas.'))
      const file = h('input', 'file-input')
      file.type = 'file'
      file.accept = 'audio/*'
      file.addEventListener('change', () => {
        const chosen = file.files?.[0]
        if (!chosen) return
        void this.cb.loadMusic(chosen).then(ok => {
          this.toast(ok ? 'Música carregada. Vai ouvir-se nas vitórias.' : 'Não consegui ler esse ficheiro de áudio.', ok ? 'win' : 'lose')
          if (ok) this.openSettings()
        })
      })
      const musicRow = h('div', 'music-row')
      musicRow.append(h('span', 'muted', data.customMusicName ? `Carregada: ${data.customMusicName}` : 'Nenhuma música carregada'))
      musicRow.append(button('Testar', 'btn small', () => this.cb.playCustom()))
      body.append(file, musicRow)
      body.append(this.slider('Volume da música personalizada', data.customMusicVolume, v => this.cb.settings({ customMusicVolume: v })))
      body.append(this.toggle('Música personalizada ativa', data.customMusicEnabled, v => this.cb.settings({ customMusicEnabled: v })))
      body.append(this.section('Gráficos e câmara'))
      const quality = h('select', 'field')
      for (const q of ['low', 'medium', 'high'] as const) {
        const opt = h('option', '', q === 'low' ? 'Baixa' : q === 'medium' ? 'Média' : 'Alta')
        opt.value = q
        if (q === data.quality) opt.selected = true
        quality.append(opt)
      }
      quality.addEventListener('change', () => this.cb.settings({ quality: quality.value as SaveData['quality'] }))
      const qrow = h('label', 'field-row', 'Qualidade gráfica')
      qrow.append(quality)
      body.append(qrow)
      body.append(this.slider('Sensibilidade da câmara', data.sensitivity, v => this.cb.settings({ sensitivity: v }), 0.2, 3, 0.05, v => v.toFixed(2)))
      body.append(this.toggle('Inverter eixo vertical', data.invertY, v => this.cb.settings({ invertY: v })))
      body.append(this.toggle('Reduzir animações', data.reducedMotion, v => this.cb.settings({ reducedMotion: v })))
      body.append(this.section('Jogador'))
      const name = h('input', 'field')
      name.value = data.playerName
      name.maxLength = 18
      name.addEventListener('change', () => this.cb.settings({ playerName: name.value.trim() || 'Jogador' }))
      const nrow = h('label', 'field-row', 'Nome')
      nrow.append(name)
      body.append(nrow)
      body.append(this.section('Aparência'))
      body.append(
        this.colorRow('Fato', data.appearance.suit, v => this.cb.appearance({ ...this.save.data.appearance, suit: v })),
        this.colorRow('Tom de pele', data.appearance.skin, v => this.cb.appearance({ ...this.save.data.appearance, skin: v })),
        this.colorRow('Gravata', data.appearance.accent, v => this.cb.appearance({ ...this.save.data.appearance, accent: v })),
      )
      const hat = h('select', 'field')
      const hats: [HatStyle, string][] = [['none', 'Sem chapéu'], ['fedora', 'Fedora'], ['crown', 'Coroa'], ['visor', 'Viseira']]
      for (const [value, label] of hats) {
        const opt = h('option', '', label)
        opt.value = value
        if (value === data.appearance.hat) opt.selected = true
        hat.append(opt)
      }
      hat.addEventListener('change', () => this.cb.appearance({ ...this.save.data.appearance, hat: hat.value as HatStyle }))
      const hrow = h('label', 'field-row', 'Chapéu')
      hrow.append(hat)
      body.append(hrow, h('p', 'hint', 'As alterações são guardadas neste dispositivo.'))
      card.append(body)
    })
  }

  private section(title: string): HTMLElement {
    return h('h3', 'settings-section', title)
  }

  private slider(label: string, value: number, onInput: (v: number) => void, min = 0, max = 1, step = 0.01, format: (v: number) => string = v => `${Math.round(v * 100)}%`): HTMLElement {
    const row = h('label', 'slider-row')
    const head = h('span', 'slider-head')
    const out = h('output', '', format(value))
    head.append(h('span', '', label), out)
    const input = h('input', 'range')
    input.type = 'range'
    input.min = String(min)
    input.max = String(max)
    input.step = String(step)
    input.value = String(value)
    input.addEventListener('input', () => {
      out.textContent = format(Number(input.value))
      onInput(Number(input.value))
    })
    row.append(head, input)
    return row
  }

  private toggle(label: string, checked: boolean, onChange: (v: boolean) => void): HTMLElement {
    const row = h('label', 'toggle-row')
    const input = h('input')
    input.type = 'checkbox'
    input.checked = checked
    input.addEventListener('change', () => onChange(input.checked))
    row.append(input, h('span', '', label))
    return row
  }

  private colorRow(label: string, value: string, onChange: (v: string) => void): HTMLElement {
    const row = h('label', 'field-row', label)
    const input = h('input', 'color-input')
    input.type = 'color'
    input.value = value
    input.addEventListener('input', () => onChange(input.value))
    row.append(input)
    return row
  }

  /* ------------------------------------------------------------- ranking */

  openRanking(refresh = false): void {
    if (!refresh) {
      this.screen = 'ranking'
      this.openModal(card => this.rankingBody(card))
    } else {
      const card = this.modal.querySelector('.modal')
      if (card) this.rankingBody(card as HTMLElement, true)
    }
  }

  private rankingBody(card: HTMLElement, refresh = false): void {
    if (!refresh) this.header(card, 'Ranking em tempo real')
    let body = card.querySelector<HTMLElement>('.ranking-body')
    if (!body) {
      body = h('div', 'ranking-body')
      card.append(body)
    }
    body.replaceChildren()
    const match = this.cb.match()
    const table = h('div', 'ranking')
    const head = h('div', 'ranking-row head')
    head.append(h('span', '', '#'), h('span', '', 'Jogador'), h('span', '', 'Saldo'), h('span', '', 'Maior prémio'))
    table.append(head)
    match.ranking().forEach((player, i) => {
      const row = h('div', `ranking-row${player.id === 'you' ? ' is-you' : ''}`)
      row.append(h('span', 'pos', String(i + 1)), h('span', 'name', `${player.isBot ? '♣' : '♠'} ${player.name}`), h('span', 'money', formatMoney(player.balance)), h('span', 'best', formatMoney(player.biggestWin)))
      table.append(row)
    })
    body.append(table, h('p', 'hint', `Objetivo: ${formatMoney(match.target)}. O primeiro a chegar lá vence a partida.`))
  }

  /* ------------------------------------------------------------- history */

  openHistory(refresh = false): void {
    if (!refresh) {
      this.screen = 'history'
      this.openModal(card => this.historyBody(card))
    } else {
      const card = this.modal.querySelector('.modal')
      if (card) this.historyBody(card as HTMLElement, true)
    }
  }

  private historyBody(card: HTMLElement, refresh = false): void {
    if (!refresh) this.header(card, 'Histórico de apostas')
    let body = card.querySelector<HTMLElement>('.history-body')
    if (!body) {
      body = h('div', 'history-body')
      card.append(body)
    }
    body.replaceChildren()
    const match = this.cb.match()
    const stats = h('div', 'stat-grid')
    const items: [string, string][] = [
      ['Rondas', String(match.stats.rounds)],
      ['Vitórias', String(match.stats.wins)],
      ['Derrotas', String(match.stats.losses)],
      ['Empates', String(match.stats.pushes)],
      ['Apostado', formatMoney(match.stats.wagered)],
      ['Ganho', formatMoney(match.stats.won)],
      ['Maior prémio', formatMoney(match.stats.biggestWin)],
      ['Saldo', formatMoney(match.you.balance)],
    ]
    for (const [label, value] of items) {
      const stat = h('div', 'stat')
      stat.append(h('span', '', label), h('strong', '', value))
      stats.append(stat)
    }
    body.append(stats)
    if (match.history.length === 0) {
      body.append(h('p', 'hint', 'Ainda não há apostas registadas. Vai às mesas!'))
      return
    }
    const list = h('div', 'history-list')
    for (const record of match.history.slice(0, 30)) {
      const row = h('div', `history-row ${record.profit > 0 ? 'win' : record.profit < 0 ? 'lose' : 'push'}`)
      row.append(
        h('span', 'game', GAME_NAMES[record.game] ?? record.game),
        h('span', 'detail', record.detail),
        h('span', 'bet', `Aposta ${formatMoney(record.bet)}`),
        h('span', 'profit', signed(record.profit)),
        h('span', 'time', new Date(record.at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })),
      )
      list.append(row)
    }
    body.append(list)
  }

  /* ---------------------------------------------------------------- help */

  openHelp(): void {
    this.screen = 'help'
    this.openModal(card => {
      this.header(card, 'Como jogar')
      const body = h('div', 'help')
      body.append(h('p', '', 'Explora o salão em terceira pessoa, aproxima-te de uma mesa e carrega em Jogar (E no teclado). Todas as apostas são em dólares virtuais; começas com $1.000 e vences ao chegar a $1.000.000.'))
      const controls = h('div', 'help-grid')
      const c: [string, string][] = [
        ['WASD / setas', 'Mover pelo salão'],
        ['Rato', 'Rodar a câmara (clica para capturar)'],
        ['E', 'Jogar na mesa mais próxima'],
        ['Esc', 'Pausa e menu'],
        ['Ecrã tátil', 'Joystick à esquerda, arrastar à direita'],
      ]
      for (const [key, text] of c) {
        const row = h('div', 'help-row')
        row.append(h('kbd', '', key), h('span', '', text))
        controls.append(row)
      }
      body.append(h('h3', 'settings-section', 'Controlos'), controls)
      const games: [GameId, string][] = [
        ['slots', 'Três símbolos iguais pagam 3x a 50x. O jackpot é de 50x com três diamantes.'],
        ['roulette', 'Roleta europeia com um zero. Pleno paga 36x; vermelho/preto, par/ímpar e altos/baixos pagam 2x; dúzias e colunas pagam 3x.'],
        ['blackjack', 'Chega perto de 21 sem passar. O dealer joga até 17. Podes pedir, ficar ou dobrar. Blackjack natural paga 2,5x.'],
        ['baccarat', 'Aposta em Player, Banker ou Empate. Player paga 2x, Banker 1,95x, Empate 9x.'],
        ['craps', 'Pass line: 7 ou 11 na saída ganham; 2, 3 ou 12 perdem. Se sair um ponto (4, 5, 6, 8, 9 ou 10), repete-o antes de um 7.'],
        ['crash', 'O multiplicador sobe em tempo real. Levanta antes do foguete explodir; se esperares demais, perdes a aposta.'],
        ['show', 'A Roda da Fortuna tem 24 segmentos e um jackpot de x15. Os outros prémios vão de x0,5 a x2.'],
        ['poker', 'Texas Hold’em a três lugares com stacks iguais. Podes desistir, igualar ou subir. A melhor mão de cinco cartas leva o pote.'],
      ]
      body.append(h('h3', 'settings-section', 'Os oito jogos'))
      for (const [game, text] of games) {
        const row = h('div', 'help-game')
        row.append(h('strong', '', GAME_NAMES[game]), h('span', '', text))
        body.append(row)
      }
      body.append(h('p', 'hint', 'Fichas: branca $1, vermelha $5, azul $10, verde $25, preta $100, roxa $500, laranja $1.000.'))
      card.append(body)
    })
  }

  /* ------------------------------------------------------------ feedback */

  toast(text: string, kind: 'win' | 'lose' | 'info' = 'info'): void {
    const el = h('div', `toast ${kind}`, text)
    this.toastLayer.append(el)
    requestAnimationFrame(() => el.classList.add('is-on'))
    window.setTimeout(() => {
      el.classList.remove('is-on')
      window.setTimeout(() => el.remove(), 350)
    }, 2600)
  }

  celebrate(profit: number, detail: string, jackpot: boolean): void {
    this.cb.playCustom()
    this.celebrateEl?.remove()
    const overlay = h('div', 'celebrate')
    overlay.append(h('div', 'celebrate-glow'), h('div', 'celebrate-title', jackpot ? 'JACKPOT!' : 'GRANDE VITÓRIA'), h('div', 'celebrate-amount', signed(profit)), h('div', 'celebrate-detail', detail))
    for (let i = 0; i < 36; i += 1) {
      const bit = h('i', 'confetti')
      bit.style.left = `${Math.random() * 100}%`
      bit.style.animationDelay = `${Math.random() * 0.6}s`
      bit.style.background = ['#ffd35c', '#ff5c8a', '#7ef9ff', '#a77bff', '#7ef9c4'][i % 5]
      overlay.append(bit)
    }
    document.body.append(overlay)
    this.celebrateEl = overlay
    requestAnimationFrame(() => overlay.classList.add('is-on'))
    window.setTimeout(() => {
      overlay.classList.remove('is-on')
      window.setTimeout(() => overlay.remove(), 500)
      if (this.celebrateEl === overlay) this.celebrateEl = null
    }, 3400)
  }

  showVictory(winnerName: string, isYou: boolean): void {
    this.screen = 'victory'
    this.closePanel()
    this.openModal(card => {
      card.classList.add('victory')
      card.append(h('div', 'trophy', '🏆'), h('h2', '', isYou ? 'Chegaste ao MILHÃO!' : `${winnerName} chegou ao milhão!`), h('p', 'muted', isYou ? 'O Casino Milionário é teu. Que noite histórica!' : 'A partida terminou. Podes tentar outra vez.'))
      const list = h('div', 'pause-actions')
      list.append(
        button('Ver ranking', 'btn', () => this.openRanking()),
        button('Jogar outra vez', 'btn primary', () => {
          this.closeModal()
          this.cb.restart()
        }),
        button('Sair para o lobby', 'btn ghost', () => {
          this.closeModal()
          this.cb.quitToLobby()
          this.showLobby()
        }),
      )
      card.append(list)
    })
  }

  addChat(name: string, text: string, kind: 'you' | 'bot' | 'system'): void {
    const row = h('div', `chat-line ${kind}`)
    if (name) row.append(h('strong', '', `${name}:`))
    row.append(h('span', '', text))
    this.chatList.append(row)
    while (this.chatList.children.length > 40) this.chatList.firstElementChild?.remove()
    this.chatList.scrollTop = this.chatList.scrollHeight
  }

  /* --------------------------------------------------------------- frame */

  frame(frameSeconds: number): void {
    this.hudTimer += frameSeconds
    if (this.hudTimer > 0.3 && this.hud.classList.contains('is-visible')) {
      this.hudTimer = 0
      this.updateHud()
    }
  }

  get panelHandle(): PanelHandle | undefined {
    return this.panel
  }
}
