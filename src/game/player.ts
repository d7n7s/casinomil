import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RAPIER, type Physics } from '../engine/physics'
import type { Appearance } from '../engine/save'
import { CONFIG } from './config'
import { CharacterModel } from './character'

const P = CONFIG.player
const UP = new THREE.Vector3(0, 1, 0)

export type PlayerIntent = { moveX: number; moveY: number; sprint: boolean }
export type PlayerEvent = { type: 'step'; speed: number }

/**
 * Third-person casino guest on Rapier's kinematic character controller: camera-relative
 * walking, smooth acceleration, turning toward the movement direction and a blob shadow.
 */
export class Player {
  readonly root = new THREE.Group()
  readonly body: RAPIER.RigidBody
  readonly collider: RAPIER.Collider
  readonly velocity = new THREE.Vector3()
  grounded = false
  facing = 0
  speed = 0
  private readonly controller: RAPIER.KinematicCharacterController
  private readonly character: CharacterModel
  private readonly shadow: THREE.Mesh
  private stepPhase = 0

  constructor(private readonly physics: Physics, spawn: THREE.Vector3, guest: GLTF | undefined, appearance: Appearance) {
    const world = physics.world
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y, spawn.z))
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(P.halfHeight, P.radius).setFriction(0), this.body)
    this.controller = world.createCharacterController(0.02)
    this.controller.enableAutostep(0.32, 0.22, false)
    this.controller.enableSnapToGround(0.3)
    this.controller.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(50))
    this.controller.setApplyImpulsesToDynamicBodies(true)

    this.root.position.copy(spawn)
    this.character = new CharacterModel(guest, { appearance, castShadow: true })
    this.root.add(this.character.root)
    physics.bind(this.body, this.root)

    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(P.radius * 1.5, 24),
      new THREE.MeshBasicMaterial({ color: '#05030a', transparent: true, opacity: 0.42, depthWrite: false }),
    )
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.renderOrder = 1
  }

  get shadowMesh(): THREE.Mesh {
    return this.shadow
  }

  get position(): THREE.Vector3 {
    const t = this.body.translation()
    return new THREE.Vector3(t.x, t.y, t.z)
  }

  step(dt: number, intent: PlayerIntent, cameraYaw: number): PlayerEvent[] {
    const events: PlayerEvent[] = []
    const forward = new THREE.Vector3(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw))
    const right = new THREE.Vector3().crossVectors(forward, UP)
    const wish = new THREE.Vector3().addScaledVector(right, intent.moveX).addScaledVector(forward, intent.moveY)
    const wishLen = Math.min(1, wish.length())
    if (wishLen > 0.01) wish.normalize()
    const speed = (intent.sprint ? P.sprintSpeed : P.walkSpeed) * wishLen
    const target = wish.clone().multiplyScalar(speed)
    const horizontal = new THREE.Vector3(this.velocity.x, 0, this.velocity.z)
    horizontal.lerp(target, 1 - Math.exp(-(P.acceleration / 2.2) * dt))
    this.velocity.x = horizontal.x
    this.velocity.z = horizontal.z
    this.velocity.y = Math.max(-25, this.velocity.y + P.gravity * dt)

    if (wishLen > 0.1) {
      const targetYaw = Math.atan2(-wish.x, -wish.z)
      this.facing = dampAngle(this.facing, targetYaw, P.turnSpeed, dt)
    }

    const desired = this.velocity.clone().multiplyScalar(dt)
    this.controller.computeColliderMovement(this.collider, desired)
    const moved = this.controller.computedMovement()
    this.grounded = this.controller.computedGrounded()
    if (this.grounded && this.velocity.y < 0) this.velocity.y = 0
    const cur = this.body.translation()
    const next = { x: cur.x + moved.x, y: cur.y + moved.y, z: cur.z + moved.z }
    this.body.setNextKinematicTranslation(next)

    this.speed = Math.hypot(this.velocity.x, this.velocity.z)
    this.stepPhase += dt * this.speed * 1.4
    if (this.speed > 1 && this.stepPhase > 1) {
      this.stepPhase = 0
      events.push({ type: 'step', speed: this.speed })
    }
    return events
  }

  teleport(to: THREE.Vector3): void {
    this.body.setTranslation(to, true)
    this.body.setNextKinematicTranslation(to)
    this.velocity.set(0, 0, 0)
    this.root.position.copy(to)
    this.physics.snap(this.body)
  }

  animate(dt: number, time: number): void {
    this.character.root.rotation.y = this.facing
    this.character.update(dt, this.speed)
    const feet = this.root.position.y - P.halfHeight - P.radius
    this.shadow.position.set(this.root.position.x, feet + 0.02, this.root.position.z)
    this.shadow.scale.setScalar(1)
    ;(this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.38
    void time
  }

  emote(): void {
    this.character.emote()
  }

  setAppearance(appearance: Appearance): void {
    // Rebuild accessories without reloading the model.
    const anyChar = this.character as unknown as { options: { appearance?: Appearance }; applyAccessories(): void }
    anyChar.options.appearance = appearance
    anyChar.applyAccessories()
  }
}

function dampAngle(from: number, to: number, lambda: number, dt: number): number {
  let delta = (to - from) % (Math.PI * 2)
  if (delta > Math.PI) delta -= Math.PI * 2
  if (delta < -Math.PI) delta += Math.PI * 2
  return from + delta * (1 - Math.exp(-lambda * dt))
}
