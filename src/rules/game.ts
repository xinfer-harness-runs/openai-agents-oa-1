import { deal, rankOf, ranks, readPlay, strength, type Play } from './cards.ts'
export const seats = [0, 1, 2, 3]
export type Phase =
  'waiting' | 'tribute' | 'returnTribute' | 'play' | 'handOver' | 'matchOver'
export type Move =
  | { type: 'play'; cards: string[] }
  | { type: 'pass' }
  | { type: 'tribute' | 'returnTribute'; card: string }
type Exchange = {
  from: number
  to: number
  card: string
  returned: string | null
}
type Tribute = { givers: number[]; refused: boolean; exchanges: Exchange[] }
export type LastPlay = { cards: string[] } | 'pass' | null
const emptyTrick = (): LastPlay[] => [null, null, null, null]
export function promotion(
  before: string,
  handLevel: string,
  partnerPlace: number,
) {
  return {
    level: ranks[Math.min(12, ranks.indexOf(before) + 5 - partnerPlace)],
    win: before === 'A' && handLevel === 'A' && partnerPlace <= 3,
  }
}
export function tributeChoices(
  hand: string[],
  level: string,
  returning: boolean,
) {
  const sorted = [...hand].sort(
    (a, b) => strength(a, level) - strength(b, level),
  )
  if (returning) {
    const low = sorted.filter((c) => ranks.slice(0, 9).includes(rankOf(c)))
    return low.length
      ? low
      : sorted.filter((c) => strength(c, level) === strength(sorted[0], level))
  }
  const eligible = sorted.filter((c) => c !== level + 'H')
  return eligible.filter(
    (c) => strength(c, level) === strength(eligible.at(-1)!, level),
  )
}
export class Game {
  phase: Phase = 'waiting'
  hands: string[][] = seats.map(() => [])
  handLevel: string | null = null
  turn: number | null = null
  leader: number | null = null
  top: { seat: number; cards: string[] } | null = null
  reading: Play | null = null
  pending: number[] = []
  finished: number[] = []
  lastFinished: number[] | null = null
  lastPlays = emptyTrick()
  tribute: Tribute | null = null
  gifts: { from: number; card: string }[] = []
  winner: number | null = null
  hasPlayed = false
  private passes = 0
  constructor(
    public levels = ['2', '2'],
    private levelTeam = 0,
  ) {}
  private lead(seat: number) {
    this.phase = 'play'
    this.turn = this.leader = seat
    this.pending = [seat]
    this.top = this.reading = null
    this.passes = 0
    this.lastPlays = emptyTrick()
  }
  start(cards: string[], leader: number) {
    if (this.phase !== 'waiting' && this.phase !== 'handOver')
      throw Error('Hand in progress or match finished')
    const order = this.finished
    this.lastFinished = order.length ? order : null
    if (order.length) this.levelTeam = order[0] % 2
    this.handLevel = this.levels[this.levelTeam]
    this.hands = deal(cards)
    this.finished = []
    this.tribute = null
    this.gifts = []
    this.hasPlayed = false
    this.lead(order[0] ?? leader)
    if (!order.length) return
    const givers =
      order[0] % 2 === order[1] % 2 ? order.slice(2) : order.slice(3)
    const refused =
      givers.flatMap((s) => this.hands[s]).filter((c) => c === 'BJ').length ===
      2
    this.tribute = { givers, refused, exchanges: [] }
    if (!refused) {
      this.turn = this.leader = null
      this.phase = 'tribute'
      this.pending = [...givers]
    }
  }
  act(seat: number, move: Move) {
    const exchange = move.type === 'tribute' || move.type === 'returnTribute'
    if (
      this.phase !== (exchange ? move.type : 'play') ||
      !this.pending.includes(seat)
    )
      return 'notYourTurn'
    const remaining = [...this.hands[seat]]
    const cards =
      move.type === 'pass'
        ? []
        : move.type === 'play'
          ? move.cards
          : [move.card]
    for (const c of cards) {
      const index = remaining.indexOf(c)
      if (index < 0) return 'badCards'
      remaining.splice(index, 1)
    }
    if (exchange) {
      if (
        !tributeChoices(
          this.hands[seat],
          this.handLevel!,
          move.type === 'returnTribute',
        ).includes(move.card)
      )
        return 'illegal'
      this.hands[seat] = remaining
      this.exchange(seat, move.card)
      return null
    }
    if (move.type === 'pass') {
      if (!this.top) return 'illegal'
      this.lastPlays[seat] = 'pass'
      this.passes++
      const others = seats.filter(
        (s) => s !== this.top!.seat && this.hands[s].length,
      )
      if (this.passes === others.length) {
        const last = this.top.seat
        this.lead(this.hands[last].length ? last : (last + 2) % 4)
        return null
      }
    } else {
      const play = readPlay(cards, this.handLevel!, this.reading)
      if (!play) return 'illegal'
      this.hasPlayed = true
      this.hands[seat] = remaining
      this.top = { seat, cards }
      this.reading = play
      this.passes = 0
      this.lastPlays[seat] = { cards }
      if (!remaining.length) {
        this.finished.push(seat)
        if (this.finished.includes((seat + 2) % 4)) {
          this.endHand(seat)
          return null
        }
      }
    }
    let next = seat
    do {
      next = (next + 1) % 4
    } while (!this.hands[next].length)
    this.pending = [next]
    this.turn = next
    return null
  }
  private endHand(last: number) {
    for (let i = 1; i <= 3; i++) {
      const seat = (last + i) % 4
      if (!this.finished.includes(seat)) this.finished.push(seat)
    }
    const first = this.finished[0],
      team = first % 2
    const result = promotion(
      this.levels[team],
      this.handLevel!,
      this.finished.indexOf((first + 2) % 4) + 1,
    )
    this.levels[team] = result.level
    this.winner = result.win ? team : null
    this.phase = result.win ? 'matchOver' : 'handOver'
    this.turn = null
    this.pending = []
  }
  private exchange(seat: number, card: string) {
    const tribute = this.tribute!,
      order = this.lastFinished!
    this.pending = this.pending.filter((s) => s !== seat)
    if (this.phase === 'tribute') {
      this.gifts.push({ from: seat, card })
      if (this.pending.length) return
      this.gifts.sort(
        (a, b) =>
          strength(b.card, this.handLevel!) -
            strength(a.card, this.handLevel!) ||
          ((a.from - order[0] + 4) % 4) - ((b.from - order[0] + 4) % 4),
      )
      tribute.exchanges = this.gifts.map((gift, i) => ({
        ...gift,
        to: order[i],
        returned: null,
      }))
      for (const x of tribute.exchanges) this.hands[x.to].push(x.card)
      this.pending = tribute.exchanges.map((x) => x.to)
      this.phase = 'returnTribute'
    } else {
      const x = tribute.exchanges.find((x) => x.to === seat)!
      x.returned = card
      this.hands[x.from].push(card)
      if (!this.pending.length) this.lead(tribute.exchanges[0].from)
    }
  }
}
