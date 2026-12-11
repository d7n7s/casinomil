/**
 * Web Audio mixer with master/music/SFX/custom buses. Browsers only allow audio after a user
 * gesture, so `unlock()` is called from the first click/key press.
 *
 * SFX are synthesized (no files to download); the lounge BGM is generative. The player can load
 * their own music file, decoded into an AudioBuffer and played on the custom bus when they win.
 */
export type Sfx =
  | 'ui' | 'chip' | 'card' | 'dice' | 'reel' | 'stop' | 'win' | 'bigwin' | 'lose'
  | 'bust' | 'blackjack' | 'jackpot' | 'coin' | 'whoosh' | 'tick' | 'spin' | 'cash'

export class Audio {
  readonly ctx: AudioContext
  private master: GainNode
  private music: GainNode
  private sfx: GainNode
  private custom: GainNode
  private musicTimer = 0
  private musicOn = false
  private buffers = new Map<string, AudioBuffer>()
  private customBuffer: AudioBuffer | null = null
  private customSource: AudioBufferSourceNode | null = null

  constructor() {
    this.ctx = new AudioContext()
    this.master = this.ctx.createGain()
    this.music = this.ctx.createGain()
    this.sfx = this.ctx.createGain()
    this.custom = this.ctx.createGain()
    this.music.connect(this.master)
    this.sfx.connect(this.master)
    this.custom.connect(this.master)
    this.master.connect(this.ctx.destination)
    this.custom.gain.value = 0.8
  }

  unlock(): void {
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  /** Volumes in 0..1. `master` scales everything; muted silences all buses. */
  setVolumes(master: number, music: number, sfx: number, muted = false, customVolume = 0.8): void {
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(muted ? 0 : master, t, 0.05)
    this.music.gain.setTargetAtTime(music * 0.5, t, 0.05)
    this.sfx.gain.setTargetAtTime(sfx * 0.85, t, 0.05)
    this.custom.gain.setTargetAtTime(muted ? 0 : customVolume, t, 0.05)
  }

  async load(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url)
    if (cached) return cached
    const data = await (await fetch(url)).arrayBuffer()
    const buffer = await this.ctx.decodeAudioData(data)
    this.buffers.set(url, buffer)
    return buffer
  }

  playBuffer(buffer: AudioBuffer, bus: 'music' | 'sfx' = 'sfx', loop = false): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = loop
    src.connect(bus === 'music' ? this.music : this.sfx)
    src.start()
    return src
  }

  /** Decode a file chosen by the player for their victory music. */
  async decodeFile(file: File): Promise<AudioBuffer> {
    const data = await file.arrayBuffer()
    return this.ctx.decodeAudioData(data)
  }

  setCustomBuffer(buffer: AudioBuffer | null): void {
    this.customBuffer = buffer
  }

  get hasCustomTrack(): boolean {
    return this.customBuffer !== null
  }

  /** Play the player's own victory music once; returns false when none is loaded. */
  playCustom(): boolean {
    if (!this.customBuffer) return false
    this.stopCustom()
    const src = this.ctx.createBufferSource()
    src.buffer = this.customBuffer
    src.connect(this.custom)
    src.start()
    src.onended = () => {
      if (this.customSource === src) this.customSource = null
    }
    this.customSource = src
    return true
  }

  stopCustom(): void {
    if (!this.customSource) return
    try {
      this.customSource.stop()
    } catch {
      // Already stopped.
    }
    this.customSource = null
  }

  play(name: Sfx): void {
    if (this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    const tone = (freq: number, end: number, dur: number, type: OscillatorType, vol: number, delay = 0) => {
      const o = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      o.type = type
      o.frequency.setValueAtTime(freq, t + delay)
      o.frequency.exponentialRampToValueAtTime(Math.max(end, 20), t + delay + dur)
      g.gain.setValueAtTime(0.0001, t + delay)
      g.gain.exponentialRampToValueAtTime(vol, t + delay + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur)
      o.connect(g).connect(this.sfx)
      o.start(t + delay)
      o.stop(t + delay + dur + 0.05)
    }
    const noise = (dur: number, vol: number, filterFreq: number, delay = 0) => {
      const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur))
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length)
      const src = this.ctx.createBufferSource()
      src.buffer = buffer
      const filter = this.ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = filterFreq
      const g = this.ctx.createGain()
      g.gain.value = vol
      src.connect(filter).connect(g).connect(this.sfx)
      src.start(t + delay)
    }
    switch (name) {
      case 'ui': tone(660, 700, 0.05, 'triangle', 0.12); break
      case 'chip': tone(520, 340, 0.05, 'square', 0.08); tone(780, 640, 0.04, 'triangle', 0.06, 0.02); break
      case 'card': noise(0.09, 0.16, 2400); break
      case 'dice': noise(0.05, 0.14, 1600); noise(0.04, 0.1, 2100, 0.06); tone(180, 120, 0.05, 'sine', 0.06); break
      case 'reel': tone(240, 260, 0.04, 'sawtooth', 0.025); break
      case 'stop': tone(320, 160, 0.08, 'square', 0.07); break
      case 'tick': tone(1200, 1150, 0.02, 'sine', 0.05); break
      case 'win': [523, 659, 784].forEach((f, i) => tone(f, f * 1.01, 0.22, 'triangle', 0.18, i * 0.08)); break
      case 'bigwin': [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f * 1.01, 0.34, 'triangle', 0.2, i * 0.1)); tone(1047, 2093, 0.6, 'sine', 0.08, 0.5); break
      case 'jackpot': [392, 523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, f * 1.005, 0.5, 'triangle', 0.22, i * 0.09)); break
      case 'lose': [330, 294, 262].forEach((f, i) => tone(f, f * 0.98, 0.3, 'sine', 0.16, i * 0.12)); break
      case 'bust': tone(180, 70, 0.45, 'sawtooth', 0.16); break
      case 'blackjack': [784, 988, 1175, 1568].forEach((f, i) => tone(f, f * 1.01, 0.28, 'triangle', 0.2, i * 0.07)); break
      case 'coin': tone(1400, 2100, 0.06, 'square', 0.05); tone(1800, 2400, 0.05, 'square', 0.04, 0.04); break
      case 'whoosh': noise(0.35, 0.12, 900); break
      case 'spin': noise(0.6, 0.05, 700); break
      case 'cash': tone(1047, 1047, 0.05, 'square', 0.06); tone(1319, 1319, 0.05, 'square', 0.06, 0.05); tone(1568, 1568, 0.12, 'square', 0.06, 0.1); break
    }
  }

  /** Generative lounge BGM: soft seventh chords and a sparse music-box arpeggio. */
  startMusic(): void {
    if (this.musicOn) return
    this.musicOn = true
    const chords = [
      [130.8, 164.8, 196, 246.9],
      [110, 130.8, 164.8, 196],
      [87.3, 130.8, 174.6, 220],
      [98, 123.5, 146.8, 196],
    ]
    const arps = [
      [523.3, 659.3, 784, 659.3, 523.3, 392],
      [440, 523.3, 659.3, 523.3, 440, 329.6],
      [349.2, 440, 523.3, 440, 349.2, 261.6],
      [392, 493.9, 587.3, 493.9, 392, 293.7],
    ]
    let bar = 0
    const schedule = () => {
      if (!this.musicOn) return
      const t = this.ctx.currentTime + 0.08
      const chord = chords[bar % chords.length]
      for (const f of chord) {
        const o = this.ctx.createOscillator()
        const g = this.ctx.createGain()
        o.type = 'sine'
        o.frequency.value = f
        o.detune.value = (Math.random() - 0.5) * 6
        g.gain.setValueAtTime(0.0001, t)
        g.gain.linearRampToValueAtTime(0.035, t + 0.9)
        g.gain.linearRampToValueAtTime(0.0001, t + 3.9)
        o.connect(g).connect(this.music)
        o.start(t)
        o.stop(t + 4)
      }
      const arp = arps[bar % arps.length]
      arp.forEach((f, i) => {
        const o = this.ctx.createOscillator()
        const g = this.ctx.createGain()
        o.type = 'triangle'
        o.frequency.value = f
        const at = t + 0.25 + i * 0.42
        g.gain.setValueAtTime(0.0001, at)
        g.gain.exponentialRampToValueAtTime(0.028, at + 0.02)
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.38)
        o.connect(g).connect(this.music)
        o.start(at)
        o.stop(at + 0.4)
      })
      bar += 1
      this.musicTimer = window.setTimeout(schedule, 3800)
    }
    schedule()
  }

  stopMusic(): void {
    this.musicOn = false
    clearTimeout(this.musicTimer)
  }
}
