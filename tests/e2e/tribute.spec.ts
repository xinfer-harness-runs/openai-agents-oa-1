import { test, expect } from './fixture'
import WebSocket from 'ws'
import { deck, hint } from '../../src/rules/cards.ts'
import type { Snapshot } from '../../src/table.ts'

// Play out a real first hand. Both opponents pass, so seat 0 finishes first,
// then seat 2 inherits the lead and finishes second.
async function finishFirstHand(
  base: string,
  tokens: string[],
  start: () => Promise<unknown>,
) {
  const ready: Promise<void>[] = [],
    ended: Promise<void>[] = []
  const sockets = tokens.map((token) => {
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws?token=' + token)
    ready.push(new Promise((resolve) => ws.once('message', () => resolve())))
    ended.push(
      new Promise((resolve, reject) => {
        ws.on('error', reject)
        ws.on('message', (raw) => {
          const s = JSON.parse(raw.toString()) as Snapshot
          if (s.type !== 'state') {
            reject(Error(raw.toString()))
            return
          }
          if (s.phase === 'handOver') {
            resolve()
            return
          }
          if (s.turn !== s.seat) return
          ws.send(
            JSON.stringify(
              s.trick.top
                ? { type: 'pass' }
                : { type: 'play', cards: hint(s.hand, s.handLevel!) },
            ),
          )
        })
      }),
    )
    return ws
  })
  try {
    await Promise.all(ready)
    await start()
    await Promise.all(ended)
  } finally {
    for (const ws of sockets) ws.close()
  }
}
test('double tribute across two pages, timed gifts, eligible returns and received cards', async ({
  page,
  context,
  request,
  baseURL,
}) => {
  const a = await (
    await request.post('/test/tables', {
      data: {
        seats: Array(4).fill('open'),
        deck: deck(),
        firstLeader: 0,
        clockSeconds: 2,
      },
    })
  ).json()
  const path = '/test/tables/' + a.tableId
  const start = () => request.post(path + '/start')
  await finishFirstHand(baseURL!, a.seatTokens, start)
  const giver = await context.newPage()
  const url = (s: number) => '/play/' + a.tableId + '?token=' + a.seatTokens[s]
  await Promise.all([page.goto(url(0)), giver.goto(url(3))])
  const cards = deck()
  ;[cards[52], cards[53]] = [cards[53], cards[52]]
  await request.post(path + '/deck', { data: { deck: cards } })
  await start()
  const hand = page.getByRole('region', { name: 'your hand' })
  const tribute = page.getByRole('status', { name: 'tribute' })
  await expect(
    giver.getByRole('region', { name: 'you', exact: true }),
  ).toContainText('3rd')
  await expect(
    giver
      .getByRole('region', { name: 'your hand' })
      .getByRole('button', { name: 'big joker' }),
  ).toBeEnabled()
  await expect(
    giver
      .getByRole('region', { name: 'your hand' })
      .getByRole('button', { name: '3 of clubs' })
      .first(),
  ).toBeDisabled()
  await expect(tribute).toContainText('big joker')
  await expect(page.getByRole('alert')).toContainText('gave tribute')
  await expect(
    hand.getByRole('button', { name: 'big joker' }).last(),
  ).toHaveAccessibleDescription('Received in tribute')
  await expect(
    hand.getByRole('button', { name: 'big joker' }).last(),
  ).toBeDisabled()
  await page.getByRole('button', { name: 'Hint', exact: true }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(tribute).toContainText('returned')
  await expect(page.getByRole('alert')).toContainText('returned tribute')
  await expect(
    giver
      .getByRole('region', { name: 'your hand' })
      .getByTitle('Received in tribute'),
  ).toHaveCount(1)
  await expect(
    page
      .getByRole('region', { name: 'previous opponent' })
      .getByRole('img', { name: 'big joker' }),
  ).toBeVisible()
  await expect(
    page.getByRole('region', { name: 'you', exact: true }),
  ).toContainText('1st')
  await giver.getByRole('button', { name: 'Hint', exact: true }).click()
  await giver.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(tribute).toContainText('big joker')
  await expect(hand.getByTitle('Received in tribute')).toHaveCount(0)
})
