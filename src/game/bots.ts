import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { BotAgent } from './match'
import type { BotSeat } from './world'
import { CharacterModel } from './character'

export type BotAvatar = {
  agent: BotAgent
  model: CharacterModel
  target: THREE.Vector3
  waypoint: number
  state: 'walk' | 'idle' | 'sit'
  timer: number
  speed: number
  bubble: THREE.Sprite
  bubbleTime: number
  nameTag: THREE.Sprite
}

function labelSprite(text: string, width: number, height: number, opts: { bubble?: boolean; color?: string } = {}): THREE.Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true }))
  sprite.userData.canvas = canvas
  sprite.userData.ctx = ctx
  sprite.userData.tex = tex
  sprite.userData.draw = (value: string) => {
    ctx.clearRect(0, 0, width, height)
    if (opts.bubble) {
      ctx.fillStyle = 'rgba(18,12,24,0.92)'
      ctx.strokeStyle = opts.color ?? '#d4af37'
      ctx.lineWidth = 4
      const r = 22
      ctx.beginPath()
      ctx.roundRect(6, 6, width - 12, height - 26, r)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(width / 2 - 14, height - 20)
      ctx.lineTo(width / 2, height - 2)
      ctx.lineTo(width / 2 + 14, height - 20)
      ctx.fillStyle = 'rgba(18,12,24,0.92)'
      ctx.fill()
      ctx.fillStyle = '#f6ead2'
      ctx.font = '600 26px ManusCC0, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const words = value.split(' ')
      const lines: string[] = []
      let line = ''
      for (const w of words) {
        if ((line + ' ' + w).trim().length > 30) {
          lines.push(line)
          line = w
        } else line = (line + ' ' + w).trim()
      }
      if (line) lines.push(line)
      lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, width / 2, height / 2 - 6 + (i - (lines.length - 1) / 2) * 30))
    } else {
      ctx.fillStyle = 'rgba(10,7,16,0.65)'
      ctx.beginPath()
      ctx.roundRect(4, 12, width - 8, height - 24, 16)
      ctx.fill()
      ctx.fillStyle = opts.color ?? '#f3d27a'
      ctx.font = '600 30px ManusCC0, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(value, width / 2, height / 2)
    }
    tex.needsUpdate = true
  }
  sprite.userData.draw(text)
  return sprite
}

/** Simulated guests that wander the hall, sit at tables and chat. */
export class Bots {
  readonly group = new THREE.Group()
  readonly avatars: BotAvatar[] = []

  constructor(guest: GLTF | undefined, agents: BotAgent[], private readonly seats: BotSeat[], private readonly waypoints: THREE.Vector3[]) {
    agents.forEach((agent, i) => {
      const model = new CharacterModel(guest, { tint: agent.suit, tintStrength: 0.55, castShadow: true })
      const start = waypoints[i % waypoints.length].clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2))
      model.root.position.copy(start)
      const nameTag = labelSprite(agent.name, 320, 72, { color: agent.suit })
      nameTag.position.y = 2.25
      nameTag.scale.set(2.1, 0.47, 1)
      const bubble = labelSprite('', 512, 176, { bubble: true, color: agent.suit })
      bubble.position.y = 2.85
      bubble.scale.set(3.1, 1.05, 1)
      bubble.visible = false
      model.root.add(nameTag, bubble)
      this.group.add(model.root)
      this.avatars.push({
        agent,
        model,
        target: start.clone(),
        waypoint: i % waypoints.length,
        state: 'idle',
        timer: 1 + Math.random() * 4,
        speed: 1.5 + Math.random() * 0.5,
        bubble,
        bubbleTime: 0,
        nameTag,
      })
    })
  }

  say(name: string, text: string): void {
    const avatar = this.avatars.find(a => a.agent.name === name)
    if (!avatar) return
    ;(avatar.bubble.userData.draw as (t: string) => void)(text.replace(/^[^:]+:\s*/, '').slice(0, 90))
    avatar.bubbleTime = 5
    avatar.bubble.visible = true
  }

  sayTo(name: string, text: string): void {
    this.say(name, text)
  }

  /** Bot nearest a world position, for chats about the current table. */
  nearest(at: THREE.Vector3): BotAvatar | undefined {
    let best: BotAvatar | undefined
    let d = Infinity
    for (const a of this.avatars) {
      const dist = a.model.root.position.distanceToSquared(at)
      if (dist < d) {
        d = dist
        best = a
      }
    }
    return best
  }

  emoteAll(): void {
    for (const a of this.avatars) a.model.emote()
  }

  update(dt: number, playerAt: THREE.Vector3): void {
    for (const a of this.avatars) {
      a.bubbleTime = Math.max(0, a.bubbleTime - dt)
      a.bubble.visible = a.bubbleTime > 0
      const pos = a.model.root.position
      if (a.state === 'sit') {
        a.timer -= dt
        if (a.timer <= 0) {
          a.state = 'idle'
          a.timer = 0.5 + Math.random() * 2
          this.nextWaypoint(a, playerAt)
        }
      } else if (a.state === 'idle') {
        a.timer -= dt
        if (a.timer <= 0) {
          if (Math.random() < 0.22) {
            const seat = this.seats[Math.floor(Math.random() * this.seats.length)]
            if (seat && seat.position.distanceTo(pos) < 18) {
              a.target.copy(seat.position)
              a.state = 'walk'
              a.speed = 1.4 + Math.random() * 0.4
              a.model.root.userData.seatFacing = seat.facing
            } else this.nextWaypoint(a, playerAt)
          } else this.nextWaypoint(a, playerAt)
        }
      } else {
        const to = a.target.clone().sub(pos)
        to.y = 0
        const dist = to.length()
        if (dist < 0.35) {
          const seatFacing = a.model.root.userData.seatFacing as number | undefined
          if (seatFacing !== undefined) {
            a.state = 'sit'
            a.timer = 8 + Math.random() * 14
            a.model.root.rotation.y = seatFacing
            delete a.model.root.userData.seatFacing
          } else {
            a.state = 'idle'
            a.timer = 1.5 + Math.random() * 5
          }
          a.model.update(dt, 0)
        } else {
          to.normalize()
          const step = Math.min(dist, a.speed * dt)
          pos.addScaledVector(to, step)
          const targetYaw = Math.atan2(-to.x, -to.z)
          a.model.root.rotation.y = dampAngle(a.model.root.rotation.y, targetYaw, 6, dt)
          a.model.update(dt, a.speed)
        }
      }
      // Keep guests inside the hall.
      pos.x = THREE.MathUtils.clamp(pos.x, -21, 21)
      pos.z = THREE.MathUtils.clamp(pos.z, -24, 21)
      a.model.root.position.y = 0
    }
  }

  private nextWaypoint(a: BotAvatar, playerAt: THREE.Vector3): void {
    const options = [a.waypoint - 1, a.waypoint + 1, a.waypoint + 2, Math.floor(Math.random() * this.waypoints.length)]
    const pick = options[Math.floor(Math.random() * options.length)]
    a.waypoint = (pick + this.waypoints.length) % this.waypoints.length
    const wp = this.waypoints[a.waypoint]
    // Avoid converging on the player's exact spot.
    a.target.copy(wp)
    if (a.target.distanceTo(playerAt) < 1.4) a.target.add(new THREE.Vector3(1.5, 0, 1.5))
    a.state = 'walk'
    a.speed = 1.3 + Math.random() * 0.7
  }
}

function dampAngle(from: number, to: number, lambda: number, dt: number): number {
  let delta = (to - from) % (Math.PI * 2)
  if (delta > Math.PI) delta -= Math.PI * 2
  if (delta < -Math.PI) delta += Math.PI * 2
  return from + delta * (1 - Math.exp(-lambda * dt))
}
