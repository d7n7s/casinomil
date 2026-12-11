import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Physics } from '../engine/physics'
import type { Appearance } from '../engine/save'
import { FollowCamera } from './camera'
import { Bots } from './bots'
import { ChipStack } from './chips'
import { Player, type PlayerEvent } from './player'
import { TableProps } from './props'
import { World, type GameId, type Interactable, type ModelSet } from './world'
import type { Match } from './match'

export type CasinoMode = 'attract' | 'explore' | 'focus'

const ORBIT_CENTER = new THREE.Vector3(0, 1.4, -2)

/**
 * Owns the 3D casino: hall, player, follow camera, simulated guests, table props and chip
 * stacks. The UI talks to it through `focus`, `unfocus`, `showBet` and `playProps`.
 */
export class Casino {
  readonly world: World
  readonly player: Player
  readonly follow: FollowCamera
  bots: Bots
  mode: CasinoMode = 'attract'
  focused: Interactable | null = null
  reducedMotion = false
  /** Called when the player walks into or away from an interactable. */
  onPrompt: ((target: Interactable | null) => void) | null = null

  private readonly props = new Map<GameId, TableProps>()
  private readonly stacks = new Map<GameId, ChipStack>()
  private attractAngle = 0
  private lookTarget = new THREE.Vector3(0, 1.4, -2)
  private prompt: Interactable | null = null
  private celebrateTime = 0
  private time = 0

  constructor(
    readonly physics: Physics,
    models: ModelSet,
    private readonly guest: GLTF | undefined,
    appearance: Appearance,
    shadowMapSize: number,
    readonly match: Match,
  ) {
    this.world = new World(physics, shadowMapSize, models)
    this.player = new Player(physics, this.world.spawn, guest, appearance)
    this.world.scene.add(this.player.root, this.player.shadowMesh)
    this.follow = new FollowCamera(physics, this.player.collider)
    this.bots = new Bots(guest, match.bots, this.world.seats, this.world.waypoints)
    this.world.scene.add(this.bots.group)
    for (const game of ['roulette', 'blackjack', 'baccarat', 'poker', 'craps', 'show'] as GameId[]) {
      const table = this.world.tables[game]
      if (table) this.props.set(game, new TableProps(this.world.scene, table))
    }
    for (const game of ['roulette', 'blackjack', 'baccarat', 'poker', 'craps', 'show'] as GameId[]) {
      const stack = new ChipStack()
      this.world.scene.add(stack.group)
      this.stacks.set(game, stack)
    }
  }

  /** Cinematic orbit over the hall behind the title screen. */
  private attractCamera(frameSeconds: number): void {
    this.attractAngle += frameSeconds * 0.06
    const r = 18
    const pos = new THREE.Vector3(Math.cos(this.attractAngle) * r, 7.2 + Math.sin(this.attractAngle * 0.7) * 0.6, Math.sin(this.attractAngle) * r - 2)
    this.follow.camera.position.lerp(pos, 1 - Math.exp(-2.2 * frameSeconds))
    this.lookTarget.lerp(ORBIT_CENTER, 1 - Math.exp(-2.2 * frameSeconds))
    this.follow.camera.lookAt(this.lookTarget)
  }

  /** Swap the simulated guests when a new match or room size is created. */
  rebuildBots(match: Match): void {
    this.world.scene.remove(this.bots.group)
    this.bots = new Bots(this.guest, match.bots, this.world.seats, this.world.waypoints)
    this.world.scene.add(this.bots.group)
  }

  start(): void {
    this.mode = 'explore'
    this.attractAngle = 0
    this.player.teleport(this.world.spawn)
    this.player.facing = Math.PI
    this.follow.reset(this.world.spawn, 0)
    this.player.root.visible = true
    this.match.version += 1
  }

  toAttract(): void {
    this.mode = 'attract'
    this.focused = null
  }

  focus(target: Interactable): void {
    this.focused = target
    this.mode = 'focus'
    this.follow.camera.position.copy(this.follow.camera.position)
  }

  unfocus(): void {
    this.focused = null
    this.mode = 'explore'
    this.follow.update(this.player.position, { x: 0, y: 0 }, 1 / 60, false, this.reducedMotion)
  }

  setAppearance(appearance: Appearance): void {
    this.player.setAppearance(appearance)
  }

  setQuality(shadowMapSize: number): void {
    void shadowMapSize
  }

  showBet(game: GameId, amount: number): void {
    const table = this.world.tables[game]
    const stack = this.stacks.get(game)
    if (!table || !stack) return
    if (amount <= 0) stack.clear()
    else stack.show(amount, table.chipSpot)
  }

  clearBets(): void {
    for (const stack of this.stacks.values()) stack.clear()
  }

  propsFor(game: GameId): TableProps | undefined {
    return this.props.get(game)
  }

  slotScreen(index: number) {
    return this.world.slotScreens[index]
  }

  nearestInteractable(): Interactable | null {
    const p = this.player.position
    let best: Interactable | null = null
    let bestD = Infinity
    for (const target of this.world.interactables) {
      const d = Math.hypot(target.position.x - p.x, target.position.z - p.z)
      if (d < target.radius && d < bestD) {
        bestD = d
        best = target
      }
    }
    return best
  }

  celebrate(): void {
    this.celebrateTime = 4
    this.bots.emoteAll()
    this.player.emote()
    this.follow.addShake(0.7)
  }

  emote(): void {
    this.player.emote()
    this.bots.emoteAll()
  }

  /** Fixed-step simulation: player movement, guests and table props. */
  step(dt: number): PlayerEvent[] {
    let events: PlayerEvent[] = []
    if (this.mode === 'explore') {
      const intent = this.intent
      events = this.player.step(dt, intent, this.follow.yaw)
      const near = this.nearestInteractable()
      if (near !== this.prompt) {
        this.prompt = near
        this.onPrompt?.(near)
      }
    } else {
      this.player.step(dt, { moveX: 0, moveY: 0, sprint: false }, this.follow.yaw)
    }
    this.bots.update(dt, this.player.position)
    for (const p of this.props.values()) p.update(dt)
    this.world.update(dt, this.player.position)
    if (this.celebrateTime > 0) {
      this.celebrateTime = Math.max(0, this.celebrateTime - dt)
      if (this.celebrateTime === 0) this.player.teleport(this.world.spawn)
    }
    return events
  }

  private intent = { moveX: 0, moveY: 0, sprint: false }

  setIntent(moveX: number, moveY: number, sprint: boolean): void {
    this.intent.moveX = moveX
    this.intent.moveY = moveY
    this.intent.sprint = sprint
  }

  /** Per-frame camera + animation. */
  render(frameSeconds: number, alpha: number): void {
    this.time += frameSeconds
    if (this.mode === 'attract') {
      this.attractCamera(frameSeconds)
    } else if (this.mode === 'focus' && this.focused) {
      const { pos, target } = this.focused.focus
      const k = 1 - Math.exp(-4.2 * frameSeconds)
      this.follow.camera.position.lerp(pos, k)
      this.lookTarget.lerp(target, k)
      this.follow.camera.lookAt(this.lookTarget)
    } else {
      const look = this.takeLook()
      this.follow.update(this.player.position, look, frameSeconds, false, this.reducedMotion)
    }
    this.physics.sync(alpha)
    this.player.animate(frameSeconds, this.time)
    if (this.mode === 'attract') {
      this.player.root.visible = false
    } else {
      this.player.root.visible = true
    }
  }

  private pendingLook = { x: 0, y: 0 }

  addLook(dx: number, dy: number): void {
    this.pendingLook.x += dx
    this.pendingLook.y += dy
  }

  private takeLook(): { x: number; y: number } {
    const out = { ...this.pendingLook }
    this.pendingLook.x = 0
    this.pendingLook.y = 0
    return out
  }
}
