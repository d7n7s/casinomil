import * as THREE from 'three'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Appearance } from '../engine/save'

const HEIGHT = 1.76
/** The generated guest faces +X; rotate it to the game's -Z forward. */
const MODEL_YAW = Math.PI / 2

export type CharacterOptions = {
  tint?: string
  /** 0..1 strength of the colour tint over the generated texture. */
  tintStrength?: number
  appearance?: Appearance
  castShadow?: boolean
}

/**
 * One animated guest: the generated rigged GLB when available (idle/walk clips), otherwise a
 * stylised procedural body. Accessories (hat, bow tie) follow the player's appearance choices.
 */
export class CharacterModel {
  readonly root = new THREE.Group()
  private readonly inner = new THREE.Group()
  private mixer?: THREE.AnimationMixer
  private idle?: THREE.AnimationAction
  private walk?: THREE.AnimationAction
  private hopTime = 0
  private readonly accessories = new THREE.Group()
  private readonly materials: THREE.MeshStandardMaterial[] = []

  constructor(gltf: GLTF | undefined, private readonly options: CharacterOptions = {}) {
    this.root.add(this.inner)
    if (gltf) {
      const model = skeletonClone(gltf.scene)
      model.traverse(obj => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh) {
          mesh.castShadow = this.options.castShadow !== false
          mesh.receiveShadow = false
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          mesh.material = Array.isArray(mesh.material)
            ? mats.map(m => this.tint(m as THREE.MeshStandardMaterial))
            : this.tint(mats[0] as THREE.MeshStandardMaterial)
        }
      })
      const box = new THREE.Box3().setFromObject(model)
      const size = box.getSize(new THREE.Vector3())
      const s = HEIGHT / Math.max(0.001, size.y)
      model.scale.setScalar(s)
      const scaled = new THREE.Box3().setFromObject(model)
      const center = scaled.getCenter(new THREE.Vector3())
      model.position.x -= center.x
      model.position.z -= center.z
      model.position.y -= scaled.min.y
      model.rotation.y = MODEL_YAW
      this.inner.add(model)
      this.mixer = new THREE.AnimationMixer(model)
      const clips = gltf.animations ?? []
      const idleClip = clips.find(c => /idle/i.test(c.name)) ?? clips[0]
      const walkClip = clips.find(c => /walk/i.test(c.name)) ?? clips[1] ?? clips[0]
      if (idleClip) {
        this.idle = this.mixer.clipAction(idleClip)
        this.idle.play()
      }
      if (walkClip) {
        this.walk = this.mixer.clipAction(walkClip)
        this.walk.play()
        this.walk.setEffectiveWeight(0)
      }
    } else {
      this.inner.add(this.procedural())
    }
    this.inner.add(this.accessories)
    this.applyAccessories()
  }

  private tint(source: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    const m = source.clone()
    if (this.options.tint && this.options.tintStrength) {
      m.color = m.color.clone().lerp(new THREE.Color(this.options.tint), this.options.tintStrength)
    }
    this.materials.push(m)
    return m
  }

  private procedural(): THREE.Object3D {
    const g = new THREE.Group()
    const a = this.options.appearance
    const suit = new THREE.MeshStandardMaterial({ color: a?.suit ?? this.options.tint ?? '#232a3d', roughness: 0.6 })
    const skin = new THREE.MeshStandardMaterial({ color: a?.skin ?? '#e7b48c', roughness: 0.75 })
    const accent = new THREE.MeshStandardMaterial({ color: a?.accent ?? '#d4af37', roughness: 0.4, metalness: 0.4 })
    const shoe = new THREE.MeshStandardMaterial({ color: '#121218', roughness: 0.3 })
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.5, 6, 14), suit)
    torso.position.y = 1.12
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 18, 14), skin)
    head.position.y = 1.62
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.195, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: '#2a1c16', roughness: 0.8 }))
    hair.position.y = 1.64
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.22, 0.04), accent)
    tie.position.set(0, 1.38, -0.25)
    const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.55, 4, 8), suit)
    const legR = legL.clone()
    legL.position.set(-0.11, 0.52, 0)
    legR.position.set(0.11, 0.52, 0)
    const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.3), shoe)
    const shoeR = shoeL.clone()
    shoeL.position.set(-0.11, 0.08, -0.04)
    shoeR.position.set(0.11, 0.08, -0.04)
    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.5, 4, 8), suit)
    const armR = armL.clone()
    armL.position.set(-0.32, 1.12, 0)
    armR.position.set(0.32, 1.12, 0)
    armL.rotation.z = 0.12
    armR.rotation.z = -0.12
    for (const m of [torso, head, hair, tie, legL, legR, shoeL, shoeR, armL, armR]) {
      m.castShadow = true
      g.add(m)
    }
    return g
  }

  private applyAccessories(): void {
    this.accessories.clear()
    const a = this.options.appearance
    if (!a) return
    if (a.hat === 'fedora') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 24), new THREE.MeshStandardMaterial({ color: '#1b1418', roughness: 0.7 }))
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.2, 20), new THREE.MeshStandardMaterial({ color: '#1b1418', roughness: 0.7 }))
      brim.position.y = 1.86
      crown.position.y = 1.97
      this.accessories.add(brim, crown)
    } else if (a.hat === 'crown') {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.09, 16, 1, true), new THREE.MeshStandardMaterial({ color: '#e8c25a', metalness: 0.8, roughness: 0.3, side: THREE.DoubleSide }))
      band.position.y = 1.82
      this.accessories.add(band)
      for (let i = 0; i < 5; i += 1) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.14, 4), new THREE.MeshStandardMaterial({ color: '#e8c25a', metalness: 0.8, roughness: 0.3 }))
        const ang = (i / 5) * Math.PI * 2
        spike.position.set(Math.cos(ang) * 0.17, 1.93, Math.sin(ang) * 0.17)
        this.accessories.add(spike)
      }
    } else if (a.hat === 'visor') {
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.22), new THREE.MeshStandardMaterial({ color: a.accent, emissive: a.accent, emissiveIntensity: 0.5, roughness: 0.4 }))
      visor.position.set(0, 1.75, -0.12)
      this.accessories.add(visor)
    }
    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.05), new THREE.MeshStandardMaterial({ color: a.accent, roughness: 0.35, metalness: 0.3 }))
    bow.position.set(0, 1.37, -0.25)
    this.accessories.add(bow)
  }

  /** Speed in m/s; blends idle/walk clips and bobs the procedural body. */
  update(dt: number, speed: number): void {
    const moving = speed > 0.35
    if (this.mixer) {
      const target = moving ? 1 : 0
      const idleWeight = moving ? 0 : 1
      if (this.idle) this.idle.setEffectiveWeight(idleWeight)
      if (this.walk) {
        this.walk.setEffectiveWeight(target)
        this.walk.setEffectiveTimeScale(Math.min(1.6, 0.55 + speed / 5))
      }
      this.mixer.update(dt)
    } else {
      const bob = moving ? Math.abs(Math.sin(performance.now() * 0.009 * Math.min(1.6, speed / 4))) * 0.05 : Math.sin(performance.now() * 0.002) * 0.012
      this.inner.position.y = bob
      this.inner.rotation.z = moving ? Math.sin(performance.now() * 0.009) * 0.03 : 0
    }
    if (this.hopTime > 0) {
      this.hopTime -= dt
      const k = Math.max(0, this.hopTime / 0.45)
      this.inner.position.y += Math.sin(k * Math.PI) * 0.35
    }
    this.accessories.position.copy(this.inner.position)
    this.accessories.rotation.copy(this.inner.rotation)
  }

  emote(): void {
    this.hopTime = 0.45
  }

  dispose(): void {
    for (const m of this.materials) m.dispose()
  }
}
