import * as THREE from 'three'

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  return [c, ctx]
}

function texture(c: HTMLCanvasElement, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat, repeat)
  tex.anisotropy = 4
  return tex
}

/** Polished dark marble with gold veining. */
export function marbleTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 512)
  const g = ctx.createLinearGradient(0, 0, 512, 512)
  g.addColorStop(0, '#191523')
  g.addColorStop(0.45, '#241c2c')
  g.addColorStop(1, '#141019')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 22; i += 1) {
    ctx.beginPath()
    ctx.strokeStyle = `rgba(${180 + Math.random() * 50}, ${150 + Math.random() * 40}, ${90 + Math.random() * 40}, ${0.06 + Math.random() * 0.12})`
    ctx.lineWidth = 0.6 + Math.random() * 2.2
    let x = Math.random() * 512
    let y = -20
    ctx.moveTo(x, y)
    while (y < 532) {
      x += (Math.random() - 0.5) * 46
      y += 14 + Math.random() * 30
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  for (let i = 0; i < 700; i += 1) {
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.035})`
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2)
  }
  return texture(c, 7)
}

/** Deep crimson carpet with a repeating gold diamond motif. */
export function carpetTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 256)
  ctx.fillStyle = '#4a0d1d'
  ctx.fillRect(0, 0, 256, 256)
  ctx.strokeStyle = 'rgba(212,175,55,0.55)'
  ctx.lineWidth = 2
  for (let x = 0; x <= 256; x += 64) {
    for (let y = 0; y <= 256; y += 64) {
      ctx.beginPath()
      ctx.moveTo(x + 32, y + 6)
      ctx.lineTo(x + 58, y + 32)
      ctx.lineTo(x + 32, y + 58)
      ctx.lineTo(x + 6, y + 32)
      ctx.closePath()
      ctx.stroke()
      ctx.fillStyle = 'rgba(212,175,55,0.16)'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(x + 32, y + 32, 4, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255,220,150,0.55)'
      ctx.fill()
    }
  }
  return texture(c, 8)
}

/** Glowing sign texture: gold lettering with a soft halo on a dark panel. */
export function signTexture(text: string, opts: { width?: number; height?: number; color?: string; bg?: string; font?: string } = {}): THREE.CanvasTexture {
  const w = opts.width ?? 1024
  const h = opts.height ?? 256
  const [c, ctx] = canvas(w, h)
  if (opts.bg !== 'none') {
    ctx.fillStyle = opts.bg ?? '#120c18'
    ctx.fillRect(0, 0, w, h)
  } else {
    ctx.clearRect(0, 0, w, h)
  }
  const color = opts.color ?? '#f3d27a'
  ctx.font = opts.font ?? `700 ${Math.floor(h * 0.52)}px ManusCC0, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = color
  ctx.shadowBlur = h * 0.16
  ctx.fillStyle = color
  ctx.fillText(text, w / 2, h / 2 + h * 0.02)
  ctx.shadowBlur = 0
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(255,240,200,0.55)'
  ctx.strokeText(text, w / 2, h / 2 + h * 0.02)
  return texture(c)
}

export type ReelScreen = {
  canvas: HTMLCanvasElement
  texture: THREE.CanvasTexture
  draw(reels: string[], spinning: boolean, offset: number): void
}

const REEL_GLYPHS: Record<string, string> = { cherry: '🍒', lemon: '🍋', bell: '🔔', star: '⭐', seven: '7', diamond: '💎' }

/** Small canvas used as the animated slot-machine display. */
export function reelScreen(): ReelScreen {
  const [c, ctx] = canvas(256, 160)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const draw = (reels: string[], spinning: boolean, offset: number) => {
    ctx.fillStyle = '#0d0912'
    ctx.fillRect(0, 0, 256, 160)
    for (let i = 0; i < 3; i += 1) {
      const x = 12 + i * 80
      ctx.fillStyle = '#1d1320'
      ctx.fillRect(x, 12, 72, 136)
      ctx.strokeStyle = '#d4af37'
      ctx.lineWidth = 3
      ctx.strokeRect(x, 12, 72, 136)
      const symbols = Object.values(REEL_GLYPHS)
      const idx = spinning ? Math.floor((offset * 18 + i * 3) % symbols.length) : symbols.indexOf(REEL_GLYPHS[reels[i]] ?? '🍒')
      ctx.font = '52px serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#ffffff'
      ctx.fillText(symbols[(idx + symbols.length) % symbols.length], x + 36, 84)
    }
    tex.needsUpdate = true
  }
  draw(['cherry', 'lemon', 'bell'], false, 0)
  return { canvas: c, texture: tex, draw }
}

/** Big animated screen texture for the crash lounge. */
export function bigScreen(): { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; draw(multiplier: number, state: 'idle' | 'running' | 'crashed', history: number[]): void } {
  const [c, ctx] = canvas(512, 288)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const draw = (multiplier: number, state: 'idle' | 'running' | 'crashed', history: number[]) => {
    ctx.fillStyle = '#0a0710'
    ctx.fillRect(0, 0, 512, 288)
    ctx.strokeStyle = 'rgba(212,175,55,0.5)'
    ctx.lineWidth = 4
    ctx.strokeRect(6, 6, 500, 276)
    ctx.font = '700 30px ManusCC0, sans-serif'
    ctx.fillStyle = '#d4af37'
    ctx.textAlign = 'left'
    ctx.fillText('CRASH', 24, 46)
    ctx.textAlign = 'right'
    ctx.font = '20px ManusCC0, sans-serif'
    ctx.fillStyle = '#8b7a9a'
    ctx.fillText('Rocket Rush', 488, 46)
    ctx.textAlign = 'center'
    ctx.font = '700 84px ManusCC0, sans-serif'
    ctx.fillStyle = state === 'crashed' ? '#ff5570' : state === 'running' ? '#7ef9c4' : '#f3d27a'
    ctx.fillText(`${multiplier.toFixed(2)}x`, 256, 168)
    ctx.font = '18px ManusCC0, sans-serif'
    ctx.fillStyle = '#9b8ba8'
    ctx.fillText(state === 'crashed' ? 'COLIDIU' : state === 'running' ? 'EM VOO — FAZ CASH OUT!' : 'AGUARDAR APOSTAS', 256, 210)
    ctx.textAlign = 'left'
    history.slice(0, 8).forEach((h, i) => {
      ctx.fillStyle = h >= 2 ? '#7ef9c4' : '#ff8a9b'
      ctx.fillText(`${h.toFixed(2)}x`, 24 + i * 58, 258)
    })
    tex.needsUpdate = true
  }
  draw(1, 'idle', [])
  return { canvas: c, texture: tex, draw }
}

/** Face for the fortune wheel: 24 coloured segments with multiplier labels. */
export function wheelTexture(segments: { multiplier: number; color: string }[]): THREE.CanvasTexture {
  const size = 1024
  const [c, ctx] = canvas(size, size)
  const cx = size / 2
  const cy = size / 2
  const r = size * 0.47
  const n = segments.length
  for (let i = 0; i < n; i += 1) {
    const a0 = (i / n) * Math.PI * 2 - Math.PI / 2
    const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.arc(cx, cy, r, a0, a1)
    ctx.closePath()
    ctx.fillStyle = segments[i].color
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,235,180,0.5)'
    ctx.lineWidth = 3
    ctx.stroke()
    const mid = (a0 + a1) / 2
    const tx = cx + Math.cos(mid) * r * 0.72
    const ty = cy + Math.sin(mid) * r * 0.72
    ctx.save()
    ctx.translate(tx, ty)
    ctx.rotate(mid + Math.PI / 2)
    ctx.fillStyle = '#fff6dc'
    ctx.font = `700 ${size * 0.034}px ManusCC0, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(segments[i].multiplier === 15 ? 'x15' : segments[i].multiplier === 0 ? '—' : `x${segments[i].multiplier}`, 0, 0)
    ctx.restore()
  }
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.16, 0, Math.PI * 2)
  ctx.fillStyle = '#d4af37'
  ctx.fill()
  ctx.strokeStyle = '#6b4f13'
  ctx.lineWidth = 8
  ctx.stroke()
  return texture(c)
}
