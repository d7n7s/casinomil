import * as THREE from 'three'
import { CHIPS, chipOf, chipsFor, type ChipValue } from './rules'

const geometry = new THREE.CylinderGeometry(0.105, 0.105, 0.026, 28)

function topTexture(value: ChipValue, color: string, edge: string, text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(64, 64, 62, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = edge
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.arc(64, 64, 57, 0, Math.PI * 2)
  ctx.stroke()
  // Edge spots.
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2
    ctx.fillStyle = '#f7f2e6'
    ctx.beginPath()
    ctx.arc(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52, 6, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = text
  ctx.font = '700 38px ManusCC0, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(value >= 1000 ? '1K' : String(value), 64, 66)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

const materials = new Map<ChipValue, THREE.Material[]>()

function chipMaterials(value: ChipValue): THREE.Material[] {
  const cached = materials.get(value)
  if (cached) return cached
  const chip = chipOf(value)
  const side = new THREE.MeshStandardMaterial({ color: chip.color, roughness: 0.42, metalness: 0.05 })
  const top = new THREE.MeshStandardMaterial({ map: topTexture(value, chip.color, chip.edge, chip.text), roughness: 0.42 })
  const mats = [side, top, top]
  materials.set(value, mats)
  return mats
}

/** A stack of physical chips on a table; rebuilt whenever the stake changes. */
export class ChipStack {
  readonly group = new THREE.Group()
  private chips: THREE.Mesh[] = []

  constructor() {
    this.group.visible = false
  }

  show(amount: number, at: THREE.Vector3): void {
    this.clear()
    const values = chipsFor(amount)
    if (values.length === 0) return
    this.group.position.copy(at)
    this.group.visible = true
    let y = 0.015
    values.slice(0, 20).forEach((value, i) => {
      const mesh = new THREE.Mesh(geometry, chipMaterials(value))
      mesh.position.set(Math.sin(i * 2.4) * 0.012, y, Math.cos(i * 1.7) * 0.012)
      mesh.rotation.y = i * 0.6
      mesh.castShadow = true
      this.group.add(mesh)
      this.chips.push(mesh)
      y += 0.027
    })
  }

  clear(): void {
    for (const chip of this.chips) this.group.remove(chip)
    this.chips = []
    this.group.visible = false
  }
}

/** Shared chip material swatches for the HTML bet controls. */
export const CHIP_SWATCHES = CHIPS.map(c => ({ ...c }))
