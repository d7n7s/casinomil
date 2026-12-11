import './styles/main.css'
import { Audio } from './engine/audio'
import { Assets } from './engine/assets'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { initPhysics, Physics } from './engine/physics'
import { Renderer, suggestQuality } from './engine/renderer'
import { SAVE_KEY, SaveStore, type SaveData } from './engine/save'
import { Casino } from './game/casino'
import { Match } from './game/match'
import { MODEL_URLS, type ModelKey } from './game/models'
import { formatMoney } from './game/rules'
import type { ModelSet } from './game/world'
import { Ui } from './ui/ui'
import { TouchControls } from './ui/touch'

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const root = document.getElementById('ui')!
  const firstRun = safeGet(SAVE_KEY) === null
  const save = new SaveStore()
  if (firstRun) save.update({ quality: suggestQuality() })

  const audio = new Audio()
  const input = new Input(canvas)
  let match = new Match({ playerName: save.data.playerName, botCount: save.data.maxPlayers - 1, restored: save.data.progress })
  let casino!: Casino
  let renderer!: Renderer
  let physics!: Physics
  let loop!: GameLoop
  let started = false
  let paused = true
  let victoryShown = false
  let autosave = 0
  let ignoreLockLossUntil = 0

  const applySettings = (data: SaveData) => {
    input.sensitivity = data.sensitivity
    input.invertY = data.invertY
    audio.setVolumes(data.masterVolume, data.musicVolume, data.sfxVolume, data.muted, data.customMusicVolume)
    if (casino) casino.reducedMotion = data.reducedMotion
  }

  const saveProgress = () => {
    if (!started) return
    save.update({ progress: match.toSave() })
  }

  const ui = new Ui(save, audio, {
    match: () => match,
    casino: () => casino,
    createRoom: (name, maxPlayers, restore) => {
      const needsNew = restore || match.bots.length !== Math.max(1, Math.min(7, maxPlayers - 1)) || match.winnerId !== null
      if (needsNew) {
        match = new Match({
          playerName: save.data.playerName,
          botCount: maxPlayers - 1,
          restored: restore ? save.data.progress : null,
        })
        victoryShown = false
        started = false
        if (casino) casino.rebuildBots(match)
      }
      save.update({ roomName: name, maxPlayers })
      return match
    },
    startMatch: () => {
      audio.unlock()
      audio.startMusic()
      casino.start()
      started = true
      paused = false
      victoryShown = false
      loop.resetAccumulator()
      input.lockPointer()
      saveProgress()
    },
    resume: () => {
      paused = false
      loop.resetAccumulator()
      input.lockPointer()
    },
    pause: () => {
      if (!started || victoryShown) return
      paused = true
      ui.showPause()
      input.unlockPointer()
      saveProgress()
    },
    quitToLobby: () => {
      paused = true
      started = false
      casino.toAttract()
      input.unlockPointer()
      save.update({ progress: match.toSave() })
    },
    restart: () => {
      match = new Match({ playerName: save.data.playerName, botCount: save.data.maxPlayers - 1, restored: null })
      casino.rebuildBots(match)
      victoryShown = false
      started = true
      paused = false
      save.update({ progress: null })
      casino.start()
      loop.resetAccumulator()
      ui.showHud()
      audio.startMusic()
    },
    closeGame: () => {
      casino.unfocus()
      saveProgress()
    },
    settings: patch => {
      const qualityChanged = patch.quality !== undefined && patch.quality !== save.data.quality
      save.update(patch)
      applySettings(save.data)
      if (patch.playerName) match.you.name = save.data.playerName
      if (patch.maxPlayers) save.update({ maxPlayers: Math.max(2, Math.min(8, patch.maxPlayers)) })
      if (qualityChanged) renderer.applyQuality(save.data.quality)
    },
    appearance: appearance => {
      save.update({ appearance })
      casino.setAppearance(appearance)
    },
    loadMusic: async file => {
      try {
        const buffer = await audio.decodeFile(file)
        audio.setCustomBuffer(buffer)
        save.update({ customMusicName: file.name.slice(0, 80), customMusicEnabled: true })
        return true
      } catch {
        return false
      }
    },
    playCustom: () => {
      if (save.data.customMusicEnabled && audio.hasCustomTrack) audio.playCustom()
    },
    emote: () => {
      casino.emote()
      audio.play('coin')
    },
    chat: text => {
      const reply = match.botReply(text)
      const name = reply.split(':')[0]
      casino.bots.say(name, reply)
      return reply
    },
  })
  ui.showBoot(0.04)
  applySettings(save.data)

  // Load the generated models with a progress bar. Missing models fall back to simple meshes.
  const assets = new Assets()
  assets.onProgress(p => ui.setBootProgress(0.08 + p * 0.72))
  const load = async (key: ModelKey) => {
    try {
      return await assets.gltf(MODEL_URLS[key])
    } catch (error) {
      console.warn(`Model ${key} failed to load; using the procedural fallback.`, error)
      return undefined
    }
  }
  const [guest, slotMachine, rouletteTable, blackjackTable, pokerTable, baccaratTable, fonts] = await Promise.all([
    load('guest'),
    load('slotMachine'),
    load('rouletteTable'),
    load('blackjackTable'),
    load('pokerTable'),
    load('baccaratTable'),
    document.fonts.ready,
  ])
  void fonts
  const models: ModelSet = { guest: guest?.scene, slotMachine: slotMachine?.scene, rouletteTable: rouletteTable?.scene, blackjackTable: blackjackTable?.scene, pokerTable: pokerTable?.scene, baccaratTable: baccaratTable?.scene }

  ui.setBootProgress(0.84)
  await initPhysics()
  physics = new Physics()
  ui.setBootProgress(0.9)
  renderer = new Renderer(canvas, save.data.quality)
  casino = new Casino(physics, models, guest, save.data.appearance, renderer.shadowMapSize, match)
  casino.reducedMotion = save.data.reducedMotion
  casino.onPrompt = target => {
    if (ui.screen === 'hud') ui.setPrompt(target)
  }
  ui.setBootProgress(0.97)

  const interact = () => {
    if (ui.screen !== 'hud') return
    const target = casino.nearestInteractable()
    if (target) ui.openGame(target)
    else ui.toast('Aproxima-te de uma mesa ou máquina.', 'info')
  }

  loop = new GameLoop({
    beforeFrame: frameSeconds => {
      input.update(frameSeconds)
      const look = input.takeLook()
      casino.addLook(look.x, look.y)
      casino.setIntent(input.move.x, input.move.y, input.held('sprint'))
    },
    step: dt => {
      casino.step(dt)
      physics.step(dt)
      if (started && !victoryShown) {
        const events = match.tick(dt)
        for (const event of events) {
          if (event.type === 'chat') {
            ui.addChat(event.bot, event.text, 'bot')
            casino.bots.say(event.bot, event.text)
          } else if (event.type === 'bigwin') {
            ui.toast(`${event.bot} ganhou ${formatMoney(event.amount)}!`, 'info')
            casino.bots.emoteAll()
          }
        }
      }
      loop.paused = paused
    },
    render: (alpha, frameSeconds) => {
      loop.paused = paused
      if (input.consume('pause') && ui.screen === 'hud' && started) pauseGame()
      if (input.consume('interact')) interact()
      ui.frame(frameSeconds)
      casino.render(frameSeconds, alpha)
      renderer.render(casino.world.scene, casino.follow.camera)
      if (started && !victoryShown && match.winnerId) {
        victoryShown = true
        started = false
        paused = true
        input.unlockPointer()
        audio.play('jackpot')
        casino.celebrate()
        const winner = match.players.find(p => p.id === match.winnerId)
        ui.showVictory(winner?.name ?? 'Jogador', match.winnerId === 'you')
        save.update({ progress: match.toSave() })
      }
      autosave += frameSeconds
      if (autosave > 12 && started) {
        autosave = 0
        saveProgress()
      }
    },
  })
  loop.paused = true
  loop.start()

  // Pointer lock is the mouse-look mode; losing it (Escape) pauses the game.
  canvas.addEventListener('click', () => {
    if (ui.screen === 'hud' && started && input.method !== 'touch') input.lockPointer()
  })
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && ui.screen === 'hud' && started && input.method === 'keyboard' && performance.now() > ignoreLockLossUntil) {
      pauseGame()
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && started) pauseGame()
  })
  window.addEventListener('beforeunload', saveProgress)

  function pauseGame(): void {
    if (!started || victoryShown) return
    paused = true
    loop.paused = true
    ignoreLockLossUntil = performance.now() + 600
    input.unlockPointer()
    ui.showPause()
    saveProgress()
  }

  new TouchControls(root, input, () => ui.screen === 'hud' && casino.mode === 'explore', { interact, emote: () => casino.emote() })

  ui.setBootProgress(1)
  window.setTimeout(() => ui.showTitle(), 350)
  // Debug/test hook (read-only use): smoke tests inspect the screens and state through it.
  ;(window as unknown as { __casino: unknown }).__casino = { ui, save, audio, input, get casino() { return casino }, get match() { return match }, get started() { return started } }
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

boot().catch(error => {
  console.error(error)
  const el = document.getElementById('ui')
  if (el) el.innerHTML = `<div class="fatal">Não foi possível arrancar o casino: ${String((error as Error)?.message ?? error).replace(/[<>&]/g, '')}</div>`
})

