import type { Input } from '../engine/input'

/**
 * Touch layer: floating stick on the left half, drag-to-look on the right half and two action
 * buttons (Jogar / Emote). It only captures pointers while the player can walk.
 */
export class TouchControls {
  private stickId: number | null = null
  private lookId: number | null = null
  private origin = { x: 0, y: 0 }
  private last = { x: 0, y: 0 }
  private readonly stick: HTMLElement
  private readonly knob: HTMLElement
  private readonly layer: HTMLElement

  constructor(root: HTMLElement, private readonly input: Input, private readonly active: () => boolean, private readonly actions: { interact: () => void; emote: () => void }) {
    this.layer = document.createElement('div')
    this.layer.className = 'touch'
    this.layer.innerHTML = `
      <div class="touch-stick"><i></i></div>
      <div class="touch-buttons">
        <button type="button" class="touch-btn" data-touch="interact">Jogar</button>
        <button type="button" class="touch-btn alt" data-touch="emote">Emote</button>
      </div>`
    root.append(this.layer)
    this.stick = this.layer.querySelector<HTMLElement>('.touch-stick')!
    this.knob = this.stick.querySelector<HTMLElement>('i')!
    const radius = () => Math.min(56, Math.max(40, Math.min(window.innerWidth, window.innerHeight) * 0.13))

    const enable = () => document.body.classList.add('has-touch')
    if (matchMedia('(pointer: coarse)').matches) enable()
    window.addEventListener('touchstart', enable, { once: true, passive: true })
    window.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') {
        enable()
        this.input.method = 'touch'
      }
    }, { capture: true })

    const canvas = document.querySelector<HTMLCanvasElement>('#game')!
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch' || !this.active()) return
      if (e.clientX < window.innerWidth * 0.45 && this.stickId === null) {
        this.stickId = e.pointerId
        this.origin = { x: e.clientX, y: e.clientY }
        this.stick.style.left = `${e.clientX}px`
        this.stick.style.top = `${e.clientY}px`
        this.stick.classList.add('is-active')
      } else if (this.lookId === null) {
        this.lookId = e.pointerId
        this.last = { x: e.clientX, y: e.clientY }
      }
    })
    window.addEventListener('pointermove', e => {
      if (e.pointerId === this.stickId) {
        const r = radius()
        let dx = e.clientX - this.origin.x
        let dy = e.clientY - this.origin.y
        const len = Math.hypot(dx, dy)
        if (len > r) {
          dx = (dx / len) * r
          dy = (dy / len) * r
        }
        this.knob.style.transform = `translate(${dx}px, ${dy}px)`
        this.input.setTouchMove(dx / r, -dy / r)
      } else if (e.pointerId === this.lookId) {
        this.input.addTouchLook(e.clientX - this.last.x, e.clientY - this.last.y)
        this.last = { x: e.clientX, y: e.clientY }
      }
    })
    const resetStick = () => {
      this.stickId = null
      this.knob.style.transform = ''
      this.stick.classList.remove('is-active')
      this.input.setTouchMove(0, 0)
    }
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.stickId) resetStick()
      if (e.pointerId === this.lookId) this.lookId = null
    }
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('blur', () => {
      if (this.stickId !== null) resetStick()
      this.lookId = null
    })

    this.layer.querySelectorAll<HTMLElement>('[data-touch]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.touch === 'interact') this.actions.interact()
        else this.actions.emote()
      })
    })
  }
}
