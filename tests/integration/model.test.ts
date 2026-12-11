import test from 'node:test'
import assert from 'node:assert/strict'
import { runtime } from './runtime.ts'
import { deck, strength, hint } from '../../src/rules/cards.ts'
for (const model of ['fake', 'fake-illegal']) {
  test(model + ' leads through the seat protocol', async (t) => {
    const app = await runtime(t)
    const cards = deck(),
      hand = cards.filter((_, i) => i % 4 === 0)
    const table = await (
      await app.call('/test/tables', {
        seats: ['model', 'open', 'open', 'open'],
        firstLeader: 0,
        botDelayMs: 30,
        clockSeconds: 0.3,
        deck: cards,
        aiModel: model,
      })
    ).json()
    const viewer = await app.peer(table.seatTokens[1])
    const final = new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Model never led')), 2000)
      viewer.ws.on('message', (raw) => {
        const s = JSON.parse(raw.toString())
        if (s.turn === 1) {
          clearTimeout(timer)
          resolve(s)
        }
      })
    })
    await app.call('/test/tables/' + table.tableId + '/start', {})
    const state = await final
    const expected =
      model === 'fake'
        ? hint(hand, '2', null)
        : [hand.sort((a, b) => strength(a, '2') - strength(b, '2'))[0]]
    assert.deepEqual(state.trick.top.cards, expected)
    viewer.ws.close()
  })
}
