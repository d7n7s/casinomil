import * as THREE from 'three'
import type { Physics } from '../engine/physics'
import { bigScreen, carpetTexture, marbleTexture, reelScreen, signTexture, wheelTexture, type ReelScreen } from './canvasTextures'
import type { ModelKey } from './models'
import { WHEEL_SEGMENTS } from './games/show'

export type GameId = 'slots' | 'roulette' | 'blackjack' | 'poker' | 'baccarat' | 'craps' | 'crash' | 'show'
export type ModelSet = Partial<Record<ModelKey, THREE.Object3D>>

export type Interactable = {
  id: string
  game: GameId
  title: string
  subtitle: string
  position: THREE.Vector3
  radius: number
  focus: { pos: THREE.Vector3; target: THREE.Vector3 }
}

export type TableView = {
  game: GameId
  center: THREE.Vector3
  top: number
  chipSpot: THREE.Vector3
  cardSpots: { player: THREE.Vector3[]; dealer: THREE.Vector3[] }
  seats: THREE.Vector3[]
  wheel?: THREE.Object3D
}

export type BotSeat = { position: THREE.Vector3; facing: number; table: GameId }

function mat(color: THREE.ColorRepresentation, roughness = 0.7, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness })
}

const goldMat = mat('#c9a24a', 0.32, 0.85)
const darkWood = mat('#2b1714', 0.62)
const brass = mat('#8a6a2f', 0.4, 0.7)

/** Normalise a generated model to a target height, centred on the floor, then rotate it. */
function fitModel(src: THREE.Object3D, height: number, yaw: number): { group: THREE.Group; size: THREE.Vector3; top: number } {
  const inner = src.clone(true)
  inner.traverse(obj => {
    const mesh = obj as THREE.Mesh
    if (mesh.isMesh) {
      mesh.castShadow = true
      mesh.receiveShadow = true
    }
  })
  const box = new THREE.Box3().setFromObject(inner)
  const raw = box.getSize(new THREE.Vector3())
  const s = height / Math.max(0.001, raw.y)
  inner.scale.setScalar(s)
  const scaled = new THREE.Box3().setFromObject(inner)
  const center = scaled.getCenter(new THREE.Vector3())
  inner.position.x -= center.x
  inner.position.z -= center.z
  inner.position.y -= scaled.min.y
  const group = new THREE.Group()
  group.add(inner)
  group.rotation.y = yaw
  const size = raw.clone().multiplyScalar(s)
  return { group, size, top: size.y }
}

export class World {
  readonly scene = new THREE.Scene()
  readonly spawn = new THREE.Vector3(0, 0.2, 18)
  readonly interactables: Interactable[] = []
  readonly tables: Partial<Record<GameId, TableView>> = {}
  readonly seats: BotSeat[] = []
  readonly waypoints: THREE.Vector3[] = []
  readonly slotScreens: ReelScreen[] = []
  readonly showWheel: THREE.Object3D = new THREE.Group()
  readonly crashScreen = bigScreen()
  private readonly chandelierLights: THREE.PointLight[] = []
  private time = 0

  constructor(private readonly physics: Physics, shadowMapSize: number, private readonly models: ModelSet = {}) {
    this.scene.background = new THREE.Color('#08060d')
    this.scene.fog = new THREE.Fog('#08060d', 34, 95)

    this.addLights(shadowMapSize)
    this.addFloor()
    this.addWalls()
    this.addCeiling()
    this.addChandeliers()
    this.addSlots()
    this.addTable('roulette', 'rouletteTable', new THREE.Vector3(-9, 0, 2.5), 0.8, 0, 'Mesa de Roleta', 'Aposta vermelho/preto ou um número')
    this.addTable('blackjack', 'blackjackTable', new THREE.Vector3(9, 0, 2.5), 0.76, 0, 'Mesa de Blackjack', 'Chega mais perto de 21 sem passar')
    this.addTable('baccarat', 'baccaratTable', new THREE.Vector3(-9, 0, -7.5), 0.76, 0, 'Mesa de Bacará', 'Player, Banker ou Empate')
    this.addTable('poker', 'pokerTable', new THREE.Vector3(9, 0, -7.5), 0.78, 0, 'Mesa de Poker', 'Texas Hold’em contra dois convidados')
    this.addTable('craps', 'pokerTable', new THREE.Vector3(0, 0, -14), 0.82, Math.PI / 2, 'Mesa de Craps', 'Pass line: tira 7 ou 11 para ganhar')
    this.addShowStage()
    this.addCrashLounge()
    this.addBar()
    this.addPlants()
    this.addSigns()
    this.addWaypointsAndSeats()
  }

  private addLights(shadowMapSize: number): void {
    this.scene.add(new THREE.HemisphereLight('#ffe6c0', '#1a0f22', 0.5))
    this.scene.add(new THREE.AmbientLight('#ffffff', 0.16))
    const dir = new THREE.DirectionalLight('#fff2dc', 1.15)
    dir.position.set(6, 18, 8)
    dir.castShadow = true
    dir.shadow.mapSize.set(shadowMapSize, shadowMapSize)
    const cam = dir.shadow.camera
    cam.left = cam.bottom = -30
    cam.right = cam.top = 30
    cam.near = 1
    cam.far = 60
    dir.shadow.bias = -0.0006
    dir.shadow.normalBias = 0.04
    this.scene.add(dir, dir.target)

    const spots: [number, number, number, string][] = [
      [-9, 2.5, 12, '#ffe0a8'], [9, 2.5, 12, '#ffd9e8'], [-9, -7.5, 11, '#ffe8c0'], [9, -7.5, 11, '#e8e0ff'], [0, -14, 11, '#fff0d0'],
    ]
    for (const [x, z, y, color] of spots) {
      const spot = new THREE.SpotLight(color, 90, 16, 0.72, 0.7, 1.6)
      spot.position.set(x, y, z)
      spot.target.position.set(x, 0.8, z)
      this.scene.add(spot, spot.target)
    }
    const stageSpot = new THREE.SpotLight('#ffe2a0', 120, 20, 0.8, 0.6, 1.5)
    stageSpot.position.set(0, 9, -18)
    stageSpot.target.position.set(0, 1, -23)
    this.scene.add(stageSpot, stageSpot.target)
  }

  private addFloor(): void {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(46, 50), new THREE.MeshStandardMaterial({ map: marbleTexture(), roughness: 0.35, metalness: 0.08 }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    this.scene.add(floor)
    const runner = new THREE.Mesh(new THREE.PlaneGeometry(15, 38), new THREE.MeshStandardMaterial({ map: carpetTexture(), roughness: 0.95 }))
    runner.rotation.x = -Math.PI / 2
    runner.position.set(0, 0.012, 1)
    runner.receiveShadow = true
    this.scene.add(runner)
    // Gold inlay border around the carpet.
    for (const [w, d, x, z] of [[15.4, 0.16, 0, -18], [15.4, 0.16, 0, 20], [0.16, 38.3, -7.6, 1], [0.16, 38.3, 7.6, 1]] as const) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), goldMat)
      strip.position.set(x, 0.02, z)
      this.scene.add(strip)
    }
    this.physics.addStaticBox(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(46, 0.6, 50))
  }

  private addWalls(): void {
    const wall = new THREE.MeshStandardMaterial({ color: '#221428', roughness: 0.85 })
    const panel = new THREE.MeshStandardMaterial({ color: '#3a1c2c', roughness: 0.8 })
    const addWall = (x: number, z: number, w: number, d: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 9, d), wall)
      mesh.position.set(x, 4.5, z)
      mesh.receiveShadow = true
      this.scene.add(mesh)
      this.physics.addStaticBox(new THREE.Vector3(x, 4.5, z), new THREE.Vector3(w, 9, d))
    }
    addWall(-23.2, 0, 0.4, 50)
    addWall(23.2, 0, 0.4, 50)
    addWall(0, -25.2, 46.4, 0.4)
    addWall(0, 23.2, 46.4, 0.4)

    // Pilasters and fabric panels on the long walls.
    for (let z = -22; z <= 20; z += 6) {
      for (const x of [-22.85, 22.85]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.35, 9, 0.7), panel)
        p.position.set(x, 4.5, z)
        p.castShadow = true
        this.scene.add(p)
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 0.8), goldMat)
        trim.position.set(x, 7.4, z)
        this.scene.add(trim)
        const trim2 = trim.clone()
        trim2.position.y = 1.6
        this.scene.add(trim2)
      }
    }
    // Skirting.
    for (const [x, z, w, d] of [[-22.9, 0, 0.25, 50], [22.9, 0, 0.25, 50], [0, -24.9, 46, 0.25]] as const) {
      const sk = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), darkWood)
      sk.position.set(x, 0.25, z)
      this.scene.add(sk)
    }
    // Entrance doors on the south wall.
    const door = new THREE.Mesh(new THREE.BoxGeometry(4.4, 5, 0.2), new THREE.MeshStandardMaterial({ color: '#120b14', roughness: 0.4, metalness: 0.3 }))
    door.position.set(0, 2.5, 22.98)
    this.scene.add(door)
    for (const x of [-2.3, 2.3]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5.2, 0.3), goldMat)
      frame.position.set(x, 2.6, 22.9)
      this.scene.add(frame)
    }
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.8), goldMat)
    handle.rotation.z = Math.PI / 2
    handle.position.set(0, 2.3, 22.85)
    this.scene.add(handle)
  }

  private addCeiling(): void {
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(46, 50), new THREE.MeshStandardMaterial({ color: '#160e1c', roughness: 0.9 }))
    ceil.rotation.x = Math.PI / 2
    ceil.position.y = 9
    this.scene.add(ceil)
    // Coffered beams.
    for (let z = -22; z <= 22; z += 7.5) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(46, 0.35, 0.5), darkWood)
      beam.position.set(0, 8.75, z)
      this.scene.add(beam)
    }
    for (let x = -18; x <= 18; x += 9) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 50), darkWood)
      beam.position.set(x, 8.75, 0)
      this.scene.add(beam)
    }
    // Neon strips along the ceiling edges.
    const neon = new THREE.MeshStandardMaterial({ color: '#ff3d6e', emissive: '#ff2d63', emissiveIntensity: 3, roughness: 0.4 })
    for (const x of [-21.5, 21.5]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 44), neon)
      strip.position.set(x, 8.4, 0)
      this.scene.add(strip)
    }
  }

  private addChandeliers(): void {
    const positions: [number, number][] = [[0, 10], [-12, -1], [12, -1], [0, -15]]
    for (const [x, z] of positions) {
      const group = new THREE.Group()
      group.position.set(x, 7.1, z)
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6), brass)
      stem.position.y = 1.3
      group.add(stem)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.06, 8, 32), goldMat)
      ring.rotation.x = Math.PI / 2
      group.add(ring)
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 24), goldMat)
      ring2.rotation.x = Math.PI / 2
      ring2.position.y = 0.25
      group.add(ring2)
      const bulbMat = new THREE.MeshStandardMaterial({ color: '#fff2cc', emissive: '#ffdf9e', emissiveIntensity: 2.6 })
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), bulbMat)
        bulb.position.set(Math.cos(a) * 0.9, 0.08, Math.sin(a) * 0.9)
        group.add(bulb)
      }
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), new THREE.MeshStandardMaterial({ color: '#fff8e6', emissive: '#ffe8b0', emissiveIntensity: 1.2, roughness: 0.2, metalness: 0.1 }))
      crystal.scale.y = 1.8
      crystal.position.y = -0.35
      group.add(crystal)
      const light = new THREE.PointLight('#ffcf8a', 26, 18, 1.8)
      light.position.y = -0.2
      group.add(light)
      this.chandelierLights.push(light)
      this.scene.add(group)
    }
  }

  private addSlots(): void {
    const src = this.models.slotMachine
    for (let i = 0; i < 8; i += 1) {
      const z = -12 + i * 3.3
      const group = new THREE.Group()
      group.position.set(-20.8, 0, z)
      group.rotation.y = Math.PI / 2
      if (src) {
        const fitted = fitModel(src, 1.9, 0)
        group.add(fitted.group)
      } else {
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.9, 1.3), mat('#8f1d2c', 0.4, 0.2))
        body.position.y = 0.95
        body.castShadow = true
        group.add(body)
      }
      const screen = reelScreen()
      this.slotScreens.push(screen)
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.5), new THREE.MeshBasicMaterial({ map: screen.texture, toneMapped: false }))
      panel.position.set(0, 1.28, 0.71)
      group.add(panel)
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.62, 0.06), goldMat)
      frame.position.set(0, 1.28, 0.67)
      group.add(frame)
      this.scene.add(group)
      this.physics.addStaticBox(new THREE.Vector3(-20.8, 0.95, z), new THREE.Vector3(1.5, 1.9, 1.25))
      this.interactables.push({
        id: `slots-${i}`,
        game: 'slots',
        title: 'Máquina de Slots',
        subtitle: 'Jackpot de 50x com três diamantes',
        position: new THREE.Vector3(-18.6, 0, z),
        radius: 2.2,
        focus: { pos: new THREE.Vector3(-17.4, 1.7, z), target: new THREE.Vector3(-20.8, 1.3, z) },
      })
    }
  }

  private addTable(game: GameId, model: ModelKey, center: THREE.Vector3, height: number, yaw: number, title: string, subtitle: string): void {
    const group = new THREE.Group()
    group.position.copy(center)
    group.rotation.y = yaw
    let size = new THREE.Vector3(2.4, height, 1.4)
    const src = this.models[model]
    if (src) {
      const fitted = fitModel(src, height, 0)
      group.add(fitted.group)
      size = fitted.size
    } else {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.16, 32), mat(game === 'baccarat' ? '#123a6b' : '#0d5c3a', 0.95))
      top.position.y = height - 0.08
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, height - 0.16), darkWood)
      leg.position.y = (height - 0.16) / 2
      group.add(top, leg)
    }
    // Padded rail ring for readability from every angle.
    const rail = new THREE.Mesh(new THREE.TorusGeometry(Math.min(size.x, size.z) * 0.44, 0.06, 8, 40), darkWood)
    rail.rotation.x = Math.PI / 2
    rail.position.y = height + 0.03
    group.add(rail)
    this.scene.add(group)

    const footprint = new THREE.Vector3(Math.max(1.4, size.x * 0.92), height + 0.06, Math.max(1.1, size.z * 0.92))
    const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    this.physics.addStaticBox(new THREE.Vector3(center.x, footprint.y / 2, center.z), footprint, rot, 1)

    const toWorld = (x: number, z: number) => new THREE.Vector3(x, height + 0.02, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(center)
    const tableView: TableView = {
      game,
      center: center.clone(),
      top: height + 0.02,
      chipSpot: toWorld(0, 0.15),
      cardSpots: {
        player: [toWorld(-0.55, 0.45), toWorld(-0.25, 0.5), toWorld(0.05, 0.55)],
        dealer: [toWorld(-0.55, -0.35), toWorld(-0.25, -0.4), toWorld(0.05, -0.45)],
      },
      seats: [toWorld(-0.9, 0.85), toWorld(0, 0.95), toWorld(0.9, 0.85)],
    }
    this.tables[game] = tableView

    const approach = new THREE.Vector3(0, 0, 2.4).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(center)
    this.interactables.push({
      id: game,
      game,
      title,
      subtitle,
      position: approach,
      radius: 2.3,
      focus: { pos: new THREE.Vector3(approach.x * 0.55 + center.x * 0.45, 2.15, approach.z * 0.55 + center.z * 0.45), target: new THREE.Vector3(center.x, height * 0.8, center.z) },
    })
    // Chairs around the table.
    for (const seat of tableView.seats) {
      this.addChair(seat)
      this.seats.push({ position: seat.clone(), facing: Math.atan2(center.x - seat.x, center.z - seat.z), table: game })
    }
  }

  private addChair(at: THREE.Vector3): void {
    const group = new THREE.Group()
    group.position.set(at.x, 0, at.z)
    group.lookAt(0, 0, 0)
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.32, 0.14, 16), mat('#5b1424', 0.6))
    seat.position.y = 0.52
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.6, 0.1), mat('#5b1424', 0.6))
    back.position.set(0, 0.86, 0.32)
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.5), brass)
    leg.position.y = 0.25
    for (const m of [seat, back, leg]) {
      m.castShadow = true
      group.add(m)
    }
    this.scene.add(group)
  }

  private addShowStage(): void {
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.5, 0.4, 40), new THREE.MeshStandardMaterial({ color: '#2c1330', roughness: 0.5, metalness: 0.2 }))
    stage.position.set(0, 0.2, -22.5)
    stage.receiveShadow = true
    this.scene.add(stage)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.08, 8, 48), new THREE.MeshStandardMaterial({ color: '#ff3d8a', emissive: '#ff2d7a', emissiveIntensity: 2.4 }))
    rim.rotation.x = Math.PI / 2
    rim.position.set(0, 0.42, -22.5)
    this.scene.add(rim)
    this.physics.addStaticCylinder(new THREE.Vector3(0, 0.2, -22.5), 4.4, 0.4)

    // Backdrop and neon title.
    const backdrop = new THREE.Mesh(new THREE.BoxGeometry(13, 6, 0.3), new THREE.MeshStandardMaterial({ color: '#1b0f28', roughness: 0.8 }))
    backdrop.position.set(0, 4.5, -24.6)
    this.scene.add(backdrop)
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(11, 2.2), new THREE.MeshBasicMaterial({ map: signTexture('RODA DA FORTUNA', { width: 1200, height: 240, color: '#ffd76e', bg: '#1b0f28' }), toneMapped: false }))
    sign.position.set(0, 6.6, -24.4)
    this.scene.add(sign)

    // The wheel: a textured disc in a gold ring on a stand, facing the room (+Z).
    const wheelGroup = new THREE.Group()
    wheelGroup.position.set(0, 3.1, -24.1)
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.75, 64), new THREE.MeshBasicMaterial({ map: wheelTexture([...WHEEL_SEGMENTS]), toneMapped: false }))
    disc.position.z = 0.06
    const discBack = disc.clone()
    discBack.rotation.y = Math.PI
    discBack.position.z = -0.06
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.08, 10, 64), goldMat)
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.18, 20), goldMat)
    hub.rotation.x = Math.PI / 2
    wheelGroup.add(disc, discBack, ring, hub)
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 1.4, 12), brass)
    stand.position.y = -2.35
    wheelGroup.add(stand)
    this.scene.add(wheelGroup)
    ;(this.showWheel as THREE.Group).add(wheelGroup)
    ;(this.showWheel as THREE.Group).userData.disc = disc

    // Podium where the host stands.
    const podium = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 1.1, 12), darkWood)
    podium.position.set(2.6, 0.55, -21.4)
    podium.castShadow = true
    this.scene.add(podium)

    this.interactables.push({
      id: 'show',
      game: 'show',
      title: 'Roda da Fortuna',
      subtitle: 'Gira por x15 — o jackpot do espetáculo',
      position: new THREE.Vector3(0, 0, -17.6),
      radius: 2.8,
      focus: { pos: new THREE.Vector3(0, 2.6, -17.4), target: new THREE.Vector3(0, 3.2, -23.2) },
    })
    this.seats.push({ position: new THREE.Vector3(-2, 0, -18.4), facing: Math.PI, table: 'show' }, { position: new THREE.Vector3(2, 0, -18.4), facing: Math.PI, table: 'show' })
  }

  private addCrashLounge(): void {
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 4), new THREE.MeshBasicMaterial({ map: this.crashScreen.texture, toneMapped: false }))
    screen.position.set(22.8, 4.1, -16)
    screen.rotation.y = -Math.PI / 2
    this.scene.add(screen)
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.5, 7.7), darkWood)
    frame.position.set(22.95, 4.1, -16)
    this.scene.add(frame)
    // Kiosk counter.
    const kiosk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.05, 1), new THREE.MeshStandardMaterial({ color: '#2a1530', roughness: 0.4, metalness: 0.3 }))
    kiosk.position.set(18.6, 0.52, -16)
    kiosk.castShadow = true
    this.scene.add(kiosk)
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 1.15), new THREE.MeshStandardMaterial({ color: '#7ef9c4', emissive: '#3dffb0', emissiveIntensity: 1.6, roughness: 0.3 }))
    top.position.set(18.6, 1.08, -16)
    this.scene.add(top)
    this.physics.addStaticBox(new THREE.Vector3(18.6, 0.55, -16), new THREE.Vector3(2.6, 1.1, 1))
    this.interactables.push({
      id: 'crash',
      game: 'crash',
      title: 'Crash: Rocket Rush',
      subtitle: 'Faz cash out antes do foguete explodir',
      position: new THREE.Vector3(18.6, 0, -14.2),
      radius: 2.4,
      focus: { pos: new THREE.Vector3(18.4, 2.4, -13.2), target: new THREE.Vector3(21.6, 3.4, -16) },
    })
    this.seats.push({ position: new THREE.Vector3(16.6, 0, -14.6), facing: Math.PI / 2, table: 'crash' })
  }

  private addBar(): void {
    const counter = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 10), new THREE.MeshStandardMaterial({ color: '#2a1418', roughness: 0.5, metalness: 0.2 }))
    counter.position.set(21.2, 0.55, 12)
    counter.castShadow = true
    this.scene.add(counter)
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 10.2), new THREE.MeshStandardMaterial({ color: '#d9d2c4', roughness: 0.2, metalness: 0.4 }))
    top.position.set(21.2, 1.14, 12)
    this.scene.add(top)
    this.physics.addStaticBox(new THREE.Vector3(21.2, 0.55, 12), new THREE.Vector3(1.6, 1.2, 10.2))

    // Back-bar shelves with bottles.
    for (let s = 0; s < 3; s += 1) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 8), darkWood)
      shelf.position.set(22.85, 2 + s * 0.7, 12)
      this.scene.add(shelf)
      for (let b = 0; b < 12; b += 1) {
        const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.42, 8), new THREE.MeshStandardMaterial({ color: ['#2c7a4b', '#b8860b', '#6b2d3a', '#3b6ea5'][b % 4], roughness: 0.25, metalness: 0.1 }))
        bottle.position.set(22.85, 2.24 + s * 0.7, 8.4 + b * 0.62)
        this.scene.add(bottle)
      }
    }
    const barSign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.1), new THREE.MeshBasicMaterial({ map: signTexture('BAR', { width: 600, height: 200, color: '#7ef9ff', bg: '#0b1018' }), toneMapped: false }))
    barSign.position.set(22.8, 4.2, 12)
    barSign.rotation.y = -Math.PI / 2
    this.scene.add(barSign)
    for (let i = 0; i < 5; i += 1) {
      const z = 8.4 + i * 1.8
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.12, 16), mat('#7a1c2e', 0.6))
      stool.position.set(19.8, 0.7, z)
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.16, 0.7, 10), brass)
      leg.position.set(19.8, 0.35, z)
      this.scene.add(stool, leg)
      this.seats.push({ position: new THREE.Vector3(19.4, 0, z), facing: Math.PI / 2, table: 'bar' as GameId })
    }
  }

  private addPlants(): void {
    const spots: [number, number][] = [[-20.5, 21], [20.5, 21], [-20.5, -21], [20.5, -21], [-3.6, -18.2], [3.6, -18.2]]
    for (const [x, z] of spots) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.32, 0.7, 14), new THREE.MeshStandardMaterial({ color: '#4a2c1a', roughness: 0.7 }))
      pot.position.set(x, 0.35, z)
      this.scene.add(pot)
      for (let i = 0; i < 7; i += 1) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.5, 5), mat('#1f6b3a', 0.8))
        const a = (i / 7) * Math.PI * 2
        leaf.position.set(x + Math.cos(a) * 0.28, 1.35, z + Math.sin(a) * 0.28)
        leaf.rotation.z = Math.cos(a) * 0.55
        leaf.rotation.x = -Math.sin(a) * 0.55
        this.scene.add(leaf)
      }
      this.physics.addStaticCylinder(new THREE.Vector3(x, 0.5, z), 0.5, 1)
    }
  }

  private addSigns(): void {
    const entrance = new THREE.Mesh(new THREE.PlaneGeometry(13, 3.25), new THREE.MeshBasicMaterial({ map: signTexture('CASINO MILIONÁRIO', { width: 1400, height: 350, color: '#f3d27a' }), toneMapped: false }))
    entrance.position.set(0, 6.4, 22.7)
    entrance.rotation.y = Math.PI
    this.scene.add(entrance)

    const slotsSign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.2), new THREE.MeshBasicMaterial({ map: signTexture('SLOTS', { width: 700, height: 200, color: '#ff8ad8', bg: '#140b18' }), toneMapped: false }))
    slotsSign.position.set(-22.75, 5.2, 8)
    slotsSign.rotation.y = Math.PI / 2
    this.scene.add(slotsSign)

    const tablesSign = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.3), new THREE.MeshBasicMaterial({ map: signTexture('MESAS', { width: 800, height: 200, color: '#8ef9c8', bg: '#0b1414' }), toneMapped: false }))
    tablesSign.position.set(22.75, 5.2, -2)
    tablesSign.rotation.y = -Math.PI / 2
    this.scene.add(tablesSign)

    const cashSign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.2), new THREE.MeshBasicMaterial({ map: signTexture('CAIXA', { width: 700, height: 200, color: '#ffd76e', bg: '#141018' }), toneMapped: false }))
    cashSign.position.set(22.75, 5.2, 6)
    cashSign.rotation.y = -Math.PI / 2
    this.scene.add(cashSign)
  }

  private addWaypointsAndSeats(): void {
    const points: [number, number][] = [
      [0, 16], [-14, 12], [-16, 4], [-15, -4], [-15, -12], [-10, -18], [0, -10], [0, -17.5],
      [10, -18], [15, -12], [15, -4], [15, 4], [14, 12], [5, 8], [-5, 8], [0, 3],
    ]
    for (const [x, z] of points) this.waypoints.push(new THREE.Vector3(x, 0, z))
    // A couple of guests near the entrance and the bar.
    this.seats.push(
      { position: new THREE.Vector3(-5, 0, 17), facing: Math.PI, table: 'bar' as GameId },
      { position: new THREE.Vector3(5, 0, 17), facing: Math.PI, table: 'bar' as GameId },
    )
  }

  update(dt: number, _focus: THREE.Vector3): void {
    this.time += dt
    for (const [i, light] of this.chandelierLights.entries()) light.intensity = 26 + Math.sin(this.time * 1.7 + i) * 1.5
  }
}
