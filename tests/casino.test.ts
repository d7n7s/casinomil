import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { CHIPS, chipsFor, clampBet, createPlayer, debit, formatMoney, isBigWin, progressTo, rankPlayers, settle, winnerOf } from '../src/game/rules'

describe('Casino Milionário — regras base', () => {
  it('respeita o saldo inicial, meta e denominações', () => {
    expect(CONFIG.match.startBalance).toBe(1000)
    expect(CONFIG.match.target).toBe(1_000_000)
    expect(CHIPS.map(chip => chip.value)).toEqual([1, 5, 10, 25, 100, 500, 1000])
  })

  it('forma pilhas de fichas e limita apostas', () => {
    expect(chipsFor(1_126)).toEqual([1000, 100, 25, 1])
    expect(clampBet(250, 80, 100)).toBe(80)
    expect(formatMoney(1234567)).toBe('$1.234.567')
  })

  it('liquida uma vitória e regista o maior prémio', () => {
    const player = createPlayer('you', 'Jogador')
    const afterBet = debit(player, 100)
    const afterWin = settle(afterBet, 100, 3)
    expect(afterWin.balance).toBe(1_200)
    expect(afterWin.biggestWin).toBe(200)
    expect(isBigWin(200, 100)).toBe(false)
    expect(isBigWin(250, 10)).toBe(true)
  })

  it('ordena o ranking e identifica o primeiro milionário', () => {
    const players = [
      createPlayer('bot', 'Bot', 2_000, true),
      createPlayer('you', 'Jogador', CONFIG.match.target),
      createPlayer('low', 'Visitante', 500),
    ]
    expect(rankPlayers(players)[0].id).toBe('you')
    expect(winnerOf(players)?.id).toBe('you')
    expect(progressTo(500_000)).toBe(0.5)
  })
})
