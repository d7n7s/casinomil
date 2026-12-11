import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const port = 4300 + Math.floor(Math.random() * 500)
const url = `http://127.0.0.1:${port}/`
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--config', 'scripts/manus-game-assets/vite.config.mjs', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' })
let browser
const guard = setTimeout(() => fail('tempo limite excedido'), 120_000)

function cleanup() {
  clearTimeout(guard)
  try { server.kill('SIGTERM') } catch {}
}
async function fail(message) {
  console.error(`smoke: FAIL — ${message}`)
  await browser?.close().catch(() => {})
  cleanup()
  process.exit(1)
}
async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try { if ((await fetch(url)).ok) return } catch {}
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error('servidor de pré-visualização não arrancou')
}
async function activeScreen(page) {
  return page.evaluate(() => document.querySelector('.menu-layer.is-visible')?.textContent?.trim() ?? '')
}

try {
  await waitForServer()
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--no-sandbox'] })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-PT' })
  const errors = []
  const page = await context.newPage()
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', error => errors.push(String(error)))
  page.on('response', response => response.status() >= 400 && errors.push(`HTTP ${response.status()} ${response.url()}`))

  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForSelector('.title-screen', { timeout: 30_000 })
  await page.screenshot({ path: `${out}/01-title.png`, fullPage: true })
  if (!(await activeScreen(page)).includes('Começas com $1.000')) throw new Error('título sem mensagem de entrada ou saldo inicial')

  await page.getByRole('button', { name: 'Entrar no casino' }).click()
  await page.waitForSelector('.lobby')
  if (!(await activeScreen(page)).includes('Criar mesa')) throw new Error('lobby não abriu')
  await page.screenshot({ path: `${out}/02-lobby.png`, fullPage: true })

  await page.getByRole('button', { name: 'Criar mesa e entrar' }).click()
  await page.waitForSelector('.room')
  await page.waitForTimeout(3_500)
  const start = page.getByRole('button', { name: 'Começar a partida' })
  await start.waitFor({ state: 'visible' })
  if (await start.isDisabled()) throw new Error('sala não ficou pronta depois da entrada dos bots')
  await page.screenshot({ path: `${out}/03-room.png`, fullPage: true })

  await start.click()
  await page.waitForSelector('#game')
  await page.waitForSelector('.hud.is-visible')
  await page.waitForTimeout(700)
  const hud = await page.locator('.hud').textContent()
  const hudText = hud?.replace(/\s/g, '') ?? ''; if (!hudText.includes('$1000') || !hud?.includes('do milhão')) throw new Error(`HUD não mostra saldo/progresso inicial: ${hud}`)
  await page.screenshot({ path: `${out}/04-hud.png`, fullPage: true })

  await page.getByRole('button', { name: /Ranking/ }).first().click().catch(() => {})
  await page.waitForTimeout(150)
  await page.keyboard.press('Escape')
  await page.keyboard.press('KeyE')
  await page.waitForTimeout(500)
  const panel = page.locator('.panel-layer.is-visible')
  if (await panel.count()) await page.screenshot({ path: `${out}/05-game-panel.png`, fullPage: true })

  if (errors.length) throw new Error(`erros no browser:\n${errors.join('\n')}`)
  console.log('smoke: OK — título, lobby, sala com bots, HUD e interação carregados')
  await context.close()
  await browser.close()
  cleanup()
} catch (error) {
  await fail(error?.message ?? String(error))
}
