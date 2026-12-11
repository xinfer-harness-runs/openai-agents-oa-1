import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, tributeChoices, promotion } from '../../src/rules/game.ts'
const play = (g: Game, s: number, ...cards: string[]) =>
  g.act(s, { type: 'play', cards })
const pass = (g: Game, s: number) => g.act(s, { type: 'pass' })
test('finished leader hands lead to partner after all other seats pass', () => {
  const g = new Game()
  g.start(['3C', '4D', '5H', '6S'], 0)
  assert.equal(pass(g, 3), 'notYourTurn')
  assert.equal(pass(g, 0), 'illegal')
  assert.equal(play(g, 0, '3C', '3C'), 'badCards')
  assert.equal(play(g, 0, '3C'), null)
  for (const seat of [1, 2, 3]) assert.equal(pass(g, seat), null)
  assert.equal(g.turn, 2)
  assert.equal(g.top, null)
  play(g, 2, '5H')
  assert.deepEqual(g.finished, [0, 2, 3, 1])
  assert.deepEqual(g.levels, ['5', '2'])
  assert.equal(g.phase, 'handOver')
})
test('level promotions and winning at ace', () => {
  for (const [before, level, place, after, win] of [
    ['Q', 'Q', 2, 'A', false],
    ['A', 'A', 4, 'A', false],
    ['A', 'A', 3, 'A', true],
    ['A', 'K', 2, 'A', false],
    ['3', '3', 3, '5', false],
  ] as const)
    assert.deepEqual(promotion(before, level, place), { level: after, win })
  const g = new Game(['A', '2'])
  g.start(['3S', '4S', '5S', '6S'], 0)
  play(g, 0, '3S')
  play(g, 1, '4S')
  play(g, 2, '5S')
  assert.equal(g.phase, 'matchOver')
  assert.equal(g.winner, 0)
})
test('tribute candidates ignore wild hearts and return low ranks even when promoted', () => {
  assert.deepEqual(tributeChoices(['5H', '5C', 'AS'], '5', false), ['5C'])
  assert.deepEqual(tributeChoices(['5H', 'KC', '2D'], '5', true), ['2D', '5H'])
  assert.deepEqual(tributeChoices(['SJ', 'KC', 'AC'], '5', true), ['KC'])
})
function next(order: number[], cards: string[]) {
  const g = new Game()
  g.phase = 'handOver'
  g.finished = order
  g.start(cards, 0)
  return g
}
test('single tribute and refusal', () => {
  const g = next([0, 1, 2, 3], ['4S', '5S', '6S', 'SJ', 'KD', 'QD', 'JD', '8H'])
  assert.equal(g.act(3, { type: 'tribute', card: '8H' }), 'illegal')
  assert.equal(g.act(3, { type: 'tribute', card: 'SJ' }), null)
  assert.equal(g.act(0, { type: 'returnTribute', card: 'KD' }), 'illegal')
  assert.equal(g.act(0, { type: 'returnTribute', card: '4S' }), null)
  assert.equal(g.turn, 3)
  assert.ok(g.hands[3].includes('4S'))
  assert.ok(g.hands[0].includes('SJ'))
  const refused = next(
    [0, 1, 2, 3],
    ['4S', '5S', '6S', 'BJ', '4S', '5S', '6S', 'BJ'],
  )
  assert.ok(refused.tribute?.refused)
  assert.equal(refused.turn, 0)
})
test('double tribute allocates ties clockwise independent of message order', () => {
  const g = next([2, 0, 3, 1], ['4C', 'AS', '6S', 'AD', '4D', '3S', '6D', '3H'])
  for (const [s, c] of [
    [1, 'AS'],
    [3, 'AD'],
  ] as const)
    assert.equal(g.act(s, { type: 'tribute', card: c }), null)
  assert.deepEqual(
    g.tribute?.exchanges.map((x) => [x.from, x.to]),
    [
      [3, 2],
      [1, 0],
    ],
  )
  g.act(0, { type: 'returnTribute', card: '4C' })
  g.act(2, { type: 'returnTribute', card: '6D' })
  assert.equal(g.turn, 3)
})
