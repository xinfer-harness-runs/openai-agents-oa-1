export const ranks = '2 3 4 5 6 7 8 9 10 J Q K A'.split(' ')
export const suits = ['S', 'H', 'D', 'C']
export const rankOf = (card: string) =>
  card.endsWith('J') ? card : card.slice(0, -1)
export function strength(card: string, level: string) {
  const rank = rankOf(card)
  return rank === 'BJ'
    ? 15
    : rank === 'SJ'
      ? 14
      : rank === level
        ? 13
        : ranks.indexOf(rank)
}
export function deck() {
  const pack = [
    ...ranks.flatMap((rank) => suits.map((s) => rank + s)),
    'SJ',
    'BJ',
  ]
  return [...pack, ...pack]
}
export function deal(cards: string[]) {
  return Array.from({ length: 4 }, (_, seat) =>
    cards.filter((_, i) => i % 4 === seat),
  )
}
export function shuffled() {
  const cards = deck()
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}
type Kind =
  | 'single'
  | 'pair'
  | 'triple'
  | 'fullHouse'
  | 'straight'
  | 'pairs'
  | 'triples'
  | 'bomb'
  | 'flush'
  | 'jokers'
export type Play = { kind: Kind; size: number; rank: number; tier: number }
type Pattern = Play & { needs: string[]; suit?: string }
const cache = new Map<string, Pattern[]>()
function patterns(level: string) {
  const saved = cache.get(level)
  if (saved) return saved
  const list: Pattern[] = []
  function add(
    kind: Kind,
    needs: string[],
    rank: number,
    tier = 0,
    suit?: string,
  ) {
    list.push({ kind, needs, rank, tier, size: needs.length, suit })
  }
  for (const rank of [...ranks, 'SJ', 'BJ']) {
    const joker = rank.endsWith('J') && rank.length === 2
    const value = strength(joker ? rank : rank + 'C', level)
    add('single', [rank], value)
    add('pair', [rank, rank], value)
    if (joker) continue
    const triple = [rank, rank, rank]
    add('triple', triple, value)
    for (const pair of ranks)
      if (pair !== rank) add('fullHouse', [...triple, pair, pair], value)
    for (let n = 4; n <= 10; n++) add('bomb', Array(n).fill(rank), value, n)
  }
  const seq = ['A', ...ranks]
  for (const [kind, width, copies] of [
    ['straight', 5, 1],
    ['pairs', 3, 2],
    ['triples', 2, 3],
  ] as const) {
    for (let i = 0; i <= seq.length - width; i++) {
      const needs = seq
        .slice(i, i + width)
        .flatMap((r) => Array(copies).fill(r))
      const high = ranks.indexOf(needs.at(-1))
      add(kind, needs, high)
      if (kind === 'straight')
        for (const suit of suits) add('flush', needs, high, 5.5, suit)
    }
  }
  add('jokers', ['SJ', 'SJ', 'BJ', 'BJ'], 15, 11)
  list.sort((a, b) => b.tier - a.tier || b.rank - a.rank)
  cache.set(level, list)
  return list
}
function beats(play: Play, top?: Play | null) {
  return (
    !top ||
    play.tier > top.tier ||
    (play.kind === top.kind && play.size === top.size && play.rank > top.rank)
  )
}
// Match natural cards first, spending a wild only on a still-missing rank.
function choose(cards: string[], level: string, pattern: Pattern) {
  const pool = [...cards]
  const picked: string[] = []
  for (const rank of pattern.needs) {
    let index = pool.findIndex(
      (card) =>
        rankOf(card) === rank &&
        card !== level + 'H' &&
        (!pattern.suit || card.endsWith(pattern.suit)),
    )
    if (index < 0 && rank !== 'SJ' && rank !== 'BJ')
      index = pool.indexOf(level + 'H')
    if (index < 0) return null
    picked.push(pool.splice(index, 1)[0])
  }
  if (
    pattern.kind === 'straight' &&
    !picked.includes(level + 'H') &&
    picked.every((c) => c.at(-1) === picked[0].at(-1))
  )
    return null
  return picked
}
export function readPlay(
  cards: string[],
  level: string,
  top?: Play | null,
): Play | null {
  for (const p of patterns(level)) {
    if (p.size === cards.length && beats(p, top) && choose(cards, level, p)) {
      return { kind: p.kind, size: p.size, tier: p.tier, rank: p.rank }
    }
  }
  return null
}
export function hint(cards: string[], level: string, top?: Play | null) {
  // Keep bombs for replies. Lead a long combination to shorten the hand.
  const candidates = patterns(level).filter(
    (p) => p.size <= cards.length && beats(p, top),
  )
  candidates.sort(
    (a, b) => a.tier - b.tier || b.size - a.size || a.rank - b.rank,
  )
  for (const p of candidates) {
    const choice = choose(cards, level, p)
    if (choice) return choice
  }
  return []
}
