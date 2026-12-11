/** Tiny DOM helpers shared by the screens and game panels. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text) node.textContent = text
  return node
}

export function clear(node: Element): void {
  while (node.firstChild) node.removeChild(node.firstChild)
}

export function button(label: string, cls = 'btn', onClick?: () => void): HTMLButtonElement {
  const b = h('button', cls, label)
  b.type = 'button'
  if (onClick) b.addEventListener('click', onClick)
  return b
}

export function signed(amount: number): string {
  const abs = Math.abs(Math.round(amount))
  const text = `$${abs.toLocaleString('pt-PT')}`
  return amount >= 0 ? `+${text}` : `−${text}`
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, ms))
}

export function icon(name: string): HTMLSpanElement {
  return h('span', 'ico', name)
}
