import * as THREE from 'three'
import type { Card } from './games/cards'
import { rankLabel } from './games/cards'
import type { TableView } from './world'

const cardCache = new Map<string, THREE.Texture>()

function cardTexture(card: Card, hidden: boolean): THREE.Texture {
  const key = hidden ? 'back' : `${card.rank}${card.suit}`
  const cached = cardCache.get(key)
  if (cached) return cached
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 180
  const ctx = c.getContext('2d')!
  if (hidden) {
    ctx.fillStyle = '#7c1f36'
    ctx.fillRect(0, 0, 128, 180)
    ctx.strokeStyle = '#d4af37'
    ctx.lineWidth = 6
    ctx.strokeRect(8, 8, 112, 164)
    ctx.fillStyle = '#d4af37'
    ctx.font = '700 54px ManusCC0, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('CM', 64, 92)
  } else {
    ctx.fillStyle = '#f8f3e8'
    ctx.fillRect(0, 0, 128, 180)
    ctx.strokeStyle = '#d9cdb6'
    ctx.lineWidth = 4
    ctx.strokeRect(2, 2, 124, 176)
    const red = card.suit === '♥' || card.suit === '♦'
    ctx.fillStyle = red ? '#b3202f' : '#17151c'
    ctx.font = '700 42px ManusCC0, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(rankLabel(card), 12, 8)
    ctx.font = '700 54px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(card.suit, 64, 96)
    ctx.font = '700 34px ManusCC0, sans-serif'
    ctx.textAlign = 'right'
    ctx.textBaseline = 'bottom'
    ctx.fillText(rankLabel(card), 116, 172)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  cardCache.set(key, tex)
  return tex
}

function pipTexture(n: number): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#f7f2e6'
  ctx.fillRect(0, 0, 128, 128)
  ctx.fillStyle = '#1c1a22'
  const pips: Record<number, [number, number][]> = {
    1: [[0.5, 0.5]],
    2: [[0.28, 0.28], [0.72, 0.72]],
    3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
    4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
    5: [[0.26, 0.26], [0.74, 0.26], [0.5, 0.5], [0.26, 0.74], [0.74, 0.74]],
    6: [[0.28, 0.22], [0.72, 0.22], [0.28, 0.5], [0.72, 0.5], [0.28, 0.78], [0.72, 0.78]],
  }
  for (const [x, y] of pips[n] ?? pips[1]) {
    ctx.beginPath()
    ctx.arc(x * 128, y * 128, 11, 0, Math.PI * 2)
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

const pipMats = [1, 2, 3, 4, 5, 6].map(n => new THREE.MeshStandardMaterial({ map: pipTexture(n), roughness: 0.35 }))

function rouletteFace(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#1a1210'
  ctx.fillRect(0, 0, 512, 512)
  const reds = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36])
  for (let i = 0; i < 37; i += 1) {
    const a0 = (i / 37) * Math.PI * 2
    const a1 = ((i + 1) / 37) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(256, 256)
    ctx.arc(256, 256, 238, a0, a1)
    ctx.closePath()
    ctx.fillStyle = i === 0 ? '#1f8f4e' : reds.has(i) ? '#b3202f' : '#1b1a22'
    ctx.fill()
    ctx.strokeStyle = '#c9a24a'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.save()
    ctx.translate(256 + Math.cos((a0 + a1) / 2) * 190, 256 + Math.sin((a0 + a1) / 2) * 190)
    ctx.rotate((a0 + a1) / 2)
    ctx.fillStyle = '#fff6e0'
    ctx.font = '700 20px ManusCC0, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(i), 0, 0)
    ctx.restore()
  }
  ctx.beginPath()
  ctx.arc(256, 256, 60, 0, Math.PI * 2)
  ctx.fillStyle = '#c9a24a'
  ctx.fill()
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** Animated cards, dice and wheels attached to one table. */
export class TableProps {
  private cards: { mesh: THREE.Mesh; born: number }[] = []
  private dice: THREE.Mesh[] = []
  private diceTumble = 0
  private diceValues: [number, number] = [1, 1]
  private holo?: THREE.Group
  private holoSpin = 0
  private holoSpeed = 0
  private showSpin = 0
  private showSpeed = 0
  private stageWheel?: THREE.Object3D
  private time = 0

  constructor(private readonly scene: THREE.Scene, private readonly table: TableView) {
    if (table.game === 'roulette' || table.game === 'show') {
      const group = new THREE.Group()
      const disc = new THREE.Mesh(new THREE.CircleGeometry(table.game === 'roulette' ? 0.62 : 1.4, 48), new THREE.MeshBasicMaterial({ map: table.game === 'roulette' ? rouletteFace() : rouletteFace(), transparent: true, opacity: 0.92, toneMapped: false }))
      disc.rotation.x = -Math.PI / 2
      const ring = new THREE.Mesh(new THREE.TorusGeometry(table.game === 'roulette' ? 0.64 : 1.42, 0.03, 8, 48), new THREE.MeshStandardMaterial({ color: '#d4af37', metalness: 0.8, roughness: 0.3 }))
      ring.rotation.x = -Math.PI / 2
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshStandardMaterial({ color: '#fff6e0', emissive: '#fff0c0', emissiveIntensity: 0.6 }))
      ball.position.set(0.45, 0.03, 0)
      group.add(disc, ring, ball)
      group.userData.disc = disc
      group.userData.ball = ball
      if (table.game === 'roulette') {
        group.position.set(table.center.x, table.top + 1.05, table.center.z)
        group.scale.setScalar(1)
        this.scene.add(group)
        this.holo = group
      }
    }
    if (table.game === 'craps') {
      for (let i = 0; i < 2; i += 1) {
        const dice = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), pipMats)
        dice.position.set(table.center.x + (i === 0 ? -0.14 : 0.14), table.top + 0.08, table.center.z)
        dice.castShadow = true
        this.scene.add(dice)
        this.dice.push(dice)
      }
    }
  }

  setCards(player: Card[], dealer: Card[], hideDealer = false): void {
    this.clearCards()
    player.forEach((card, i) => this.addCard(card, this.table.cardSpots.player[i] ?? this.table.chipSpot, false))
    dealer.forEach((card, i) => this.addCard(card, this.table.cardSpots.dealer[i] ?? this.table.chipSpot, hideDealer && i === 1))
  }

  private addCard(card: Card, at: THREE.Vector3, hidden: boolean): void {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.28), new THREE.MeshBasicMaterial({ map: cardTexture(card, hidden), side: THREE.DoubleSide, toneMapped: false }))
    mesh.rotation.x = -Math.PI / 2
    mesh.rotation.z = (Math.random() - 0.5) * 0.18
    mesh.position.set(at.x + (Math.random() - 0.5) * 0.05, at.y + 0.012 + this.cards.length * 0.002, at.z)
    this.scene.add(mesh)
    this.cards.push({ mesh, born: this.time })
  }

  clearCards(): void {
    for (const c of this.cards) {
      this.scene.remove(c.mesh)
      ;(c.mesh.material as THREE.Material).dispose()
    }
    this.cards = []
  }

  setDice(values: [number, number]): void {
    this.diceValues = values
    this.diceTumble = 1.1
  }

  spinHolo(): void {
    this.holoSpeed = 9 + Math.random() * 3
    this.holoSpin = 0
  }

  spinShow(): void {
    this.showSpeed = 5.5
  }

  /** Rotate the stage wheel in world.ts (the disc mesh is stored on the wheel group). */
  spinStageWheel(wheel: THREE.Object3D): void {
    this.stageWheel = wheel
    this.showSpin = 0
    this.showSpeed = 6.5
  }

  update(dt: number): void {
    this.time += dt
    for (const c of this.cards) {
      const age = Math.min(0.25, this.time - c.born)
      const k = age / 0.25
      c.mesh.scale.setScalar(0.3 + 0.7 * k)
    }
    if (this.holo) {
      this.holoSpin += this.holoSpeed * dt
      this.holoSpeed = Math.max(0, this.holoSpeed - dt * 1.6)
      const disc = this.holo.userData.disc as THREE.Object3D
      disc.rotation.z = this.holoSpin
      const ball = this.holo.userData.ball as THREE.Object3D
      ball.position.set(Math.cos(this.holoSpin * 1.7) * 0.5, 0.03, Math.sin(this.holoSpin * 1.7) * 0.5)
    }
    if (this.diceTumble > 0) {
      this.diceTumble = Math.max(0, this.diceTumble - dt)
      const k = 1 - this.diceTumble / 1.1
      this.dice.forEach((die, i) => {
        die.position.y = this.table.top + 0.08 + Math.sin(k * Math.PI * 3) * 0.25 * (1 - k)
        die.rotation.x = k * (8 + i)
        die.rotation.z = k * (6 + i * 2)
        if (this.diceTumble === 0) {
          die.rotation.set(0, 0, 0)
          die.position.y = this.table.top + 0.08
          const v = this.diceValues[i] ?? 1
          die.material = [pipMats[v - 1], pipMats[(v % 6)], pipMats[v - 1], pipMats[(v % 6)], pipMats[v - 1], pipMats[(v % 6)]]
        }
      })
    }
    if (this.showSpeed > 0) {
      this.showSpin += this.showSpeed * dt
      this.showSpeed = Math.max(0, this.showSpeed - dt * 0.9)
    }
    if (this.stageWheel) {
      const disc = this.stageWheel.userData.disc as THREE.Object3D | undefined
      if (disc) disc.rotation.z = this.showSpin
    }
  }

  get stageAngle(): number {
    return this.showSpin
  }
}
