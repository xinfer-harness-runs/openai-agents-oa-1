import test from 'node:test'
import assert from 'node:assert/strict'
import { deck, deal, strength, readPlay, hint } from '../../src/rules/cards.ts'
test('two decks dealt cyclically and level strength', () => {
  const cards = deck()
  assert.equal(cards.length, 108)
  assert.equal(new Set(cards).size, 54)
  assert.deepEqual(
    deal(cards)[2],
    cards.filter((_, i) => i % 4 === 2),
  )
  assert.ok(strength('8C', '8') > strength('AS', '8'))
  assert.ok(strength('SJ', '8') > strength('8C', '8'))
})
const read = (s: string, level = '5', top?: ReturnType<typeof readPlay>) =>
  readPlay(s.split(' '), level, top)
test('recognizes each family, including low ace sequences and jokers', () => {
  for (const [cards, kind] of [
    ['SJ', 'single'],
    ['BJ BJ', 'pair'],
    ['4S 4H 4C', 'triple'],
    ['2C 2D 2S 3C 3H', 'fullHouse'],
    ['AS 2H 3C 4C 5D', 'straight'],
    ['AS AD 2H 2D 3C 3D', 'pairs'],
    ['AS AD AC 2C 2H 2D', 'triples'],
    ['7S 7C 7D 7H', 'bomb'],
    ['10S JS QS KS AS', 'flush'],
    ['SJ SJ BJ BJ', 'jokers'],
  ])
    assert.equal(read(cards)?.kind, kind, cards)
  for (const cards of [
    'SJ BJ',
    '5H SJ',
    'JS QH KD AS 2C',
    '7S 7D 7C SJ SJ',
    '',
  ])
    assert.equal(read(cards), null, cards)
})
test('wild readings and bomb hierarchy', () => {
  assert.equal(read('5H 6C 7D 8S 9H')?.rank, 8)
  assert.equal(read('5H 5H 9S')?.kind, 'triple')
  assert.equal(read('5H 9S 9H 9C')?.kind, 'bomb')
  const five = read('9C 9D 9H 9S 9C')
  const flush = read('3H 4H 5H 6H 7H', '2', five)
  assert.equal(flush?.kind, 'flush')
  assert.ok(read('4S 4S 4H 4H 4C 4D', '2', flush))
  assert.equal(read('AS AD AC AH', '2', flush), null)
  assert.equal(read('5H 5H 8S 8D 8H 8C 8S 8D 8H 8C')?.size, 10)
  assert.ok(read('5H 7C 7D 8H 8S', '5', read('4S 4D 4C 3H 3D')))
})
test('hint finds legal replies, including sequences assembled with wilds', () => {
  const top = read('2S 3H 4D 5C 6S')
  const cards = hint(['3C', '4D', '5H', '6C', '7S', 'BJ'], '5', top)
  assert.ok(readPlay(cards, '5', top))
  assert.deepEqual(hint(['3C'], '5', read('AS')), [])
})
