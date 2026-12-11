import { randomUUID } from 'node:crypto'
import { deck, hint, ranks, shuffled } from './rules/cards.ts'
import { Game, seats, tributeChoices, type Move } from './rules/game.ts'
export type Options = {
  seats: ('open' | 'bot')[]
  levels?: string[]
  levelTeam?: number
  deck?: string[]
  firstLeader?: number
  clockSeconds?: number
  botDelayMs?: number
}
const sortedDeck = deck().sort().join(',')
export const validDeck = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length === 108 &&
  [...value].sort().join(',') === sortedDeck &&
  value.every((c) => typeof c === 'string')
export function validOptions(o: Options) {
  return (
    o &&
    Array.isArray(o.seats) &&
    o.seats.length === 4 &&
    o.seats.every((s) => s === 'open' || s === 'bot') &&
    (!o.levels ||
      (Array.isArray(o.levels) &&
        o.levels.length === 2 &&
        o.levels.every((r) => ranks.includes(r)))) &&
    (o.levelTeam === undefined || [0, 1].includes(o.levelTeam)) &&
    (o.firstLeader === undefined || seats.includes(o.firstLeader)) &&
    (o.deck === undefined || validDeck(o.deck)) &&
    (o.clockSeconds === undefined ||
      (Number.isFinite(o.clockSeconds) && o.clockSeconds > 0)) &&
    (o.botDelayMs === undefined ||
      (Number.isFinite(o.botDelayMs) && o.botDelayMs >= 0))
  )
}
function parseMove(raw: string): Move | null {
  let m
  try {
    m = JSON.parse(raw)
  } catch {
    return null
  }
  if (!m || typeof m !== 'object') return null
  if (
    m.type === 'pass' ||
    (m.type === 'play' && Array.isArray(m.cards)) ||
    (['tribute', 'returnTribute'].includes(m.type) && 'card' in m)
  )
    return m
  return null
}
export type Timeout = {
  seat: number
  action: 'pass' | 'wait' | 'tribute' | 'returnTribute'
}
export type Snapshot = ReturnType<Table['snapshot']>
export function suggest(s: Snapshot): Move {
  if (s.phase === 'tribute' || s.phase === 'returnTribute')
    return {
      type: s.phase,
      card: tributeChoices(
        s.hand,
        s.handLevel!,
        s.phase === 'returnTribute',
      )[0],
    }
  const cards = hint(s.hand, s.handLevel!, s.reading)
  return cards.length ? { type: 'play', cards } : { type: 'pass' }
}
export class Table {
  readonly id = randomUUID()
  readonly matchId = randomUUID()
  readonly tokens: (string | null)[]
  readonly game: Game
  private readonly listeners = seats.map(
    () => new Set<(state: Snapshot) => void>(),
  )
  private readonly clocks = new Map<
    number,
    { deadline: number; timer: NodeJS.Timeout }
  >()
  private readonly botTimers = new Map<number, NodeJS.Timeout>()
  private autoDeal?: NodeJS.Timeout
  private timeout: Timeout | null = null
  private exchangeEnded: number | null = null
  nextDeck?: string[]
  constructor(
    private options: Options,
    private manual: boolean,
    private displayName = '',
  ) {
    this.tokens = options.seats.map((s) => (s === 'open' ? randomUUID() : null))
    this.game = new Game(options.levels, options.levelTeam)
    this.nextDeck = options.deck
  }
  start() {
    this.game.start(
      this.nextDeck ?? shuffled(),
      this.options.firstLeader ?? Math.floor(Math.random() * 4),
    )
    this.nextDeck = undefined
    this.timeout = null
    this.exchangeEnded = this.game.tribute?.refused ? Date.now() : null
    this.update()
  }
  snapshot(seat: number) {
    const g = this.game
    return {
      type: 'state' as const,
      tableId: this.id,
      matchId: this.matchId,
      seat,
      hand: g.hands[seat],
      phase: g.phase,
      pending: g.pending,
      turn: g.turn,
      levels: g.levels,
      handLevel: g.handLevel,
      trick: { leader: g.leader, top: g.top },
      lastPlays: g.lastPlays,
      finished: g.finished,
      cardsLeft: g.hands.map((h) => h.length),
      winner: g.winner,
      lastFinished: g.lastFinished,
      tribute: g.tribute,
      timeout: this.timeout,
      deadline:
        this.clocks.get(g.pending.includes(seat) ? seat : g.pending[0])
          ?.deadline ?? null,
      clockSeconds: this.options.clockSeconds ?? 30,
      names: [this.displayName, '', '', ''],
      reading: g.reading,
      hasPlayed: g.hasPlayed,
      gifts: g.gifts,
      exchangeEnded: this.exchangeEnded,
    }
  }
  subscribe(seat: number, send: (state: Snapshot) => void) {
    this.listeners[seat].add(send)
    send(this.snapshot(seat))
    return () => this.listeners[seat].delete(send)
  }
  receive(seat: number, raw: string, timeout: Timeout | null = null) {
    const move = parseMove(raw)
    if (!move) return 'badMessage'
    const phase = this.game.phase
    const error = this.game.act(seat, move)
    if (error) return error
    this.timeout = timeout
    if (phase === 'returnTribute' && this.game.phase === 'play')
      this.exchangeEnded = Date.now()
    // A second giver retains their original deadline while the first giver acts.
    for (const s of this.clocks.keys())
      if (
        s === seat ||
        phase !== this.game.phase ||
        !this.game.pending.includes(s)
      )
        this.clearSeat(s)
    this.update()
    return null
  }
  private clearSeat(s: number) {
    clearTimeout(this.clocks.get(s)?.timer)
    clearTimeout(this.botTimers.get(s))
    this.clocks.delete(s)
    this.botTimers.delete(s)
  }
  private expire(seat: number) {
    const s = this.snapshot(seat)
    if (s.phase === 'play' && !s.trick.top) {
      this.timeout = { seat, action: 'wait' }
      this.publish()
    } else {
      const move = s.phase === 'play' ? { type: 'pass' as const } : suggest(s)
      this.receive(seat, JSON.stringify(move), {
        seat,
        action: move.type as Timeout['action'],
      })
    }
  }
  private publish() {
    for (const seat of seats)
      for (const send of this.listeners[seat]) send(this.snapshot(seat))
  }
  private update() {
    for (const seat of this.game.pending) {
      if (this.clocks.has(seat)) continue
      const ms = (this.options.clockSeconds ?? 30) * 1000
      this.clocks.set(seat, {
        deadline: Date.now() + ms,
        timer: setTimeout(() => this.expire(seat), ms),
      })
      if (this.options.seats[seat] === 'bot') {
        this.botTimers.set(
          seat,
          setTimeout(
            () => {
              const move = suggest(this.snapshot(seat))
              this.receive(seat, JSON.stringify(move))
            },
            Math.min(this.options.botDelayMs ?? 800, ms / 2),
          ),
        )
      }
    }
    this.publish()
    if (!this.manual && this.game.phase === 'handOver')
      this.autoDeal = setTimeout(() => this.start(), 5000)
  }
  close() {
    clearTimeout(this.autoDeal)
    for (const seat of seats) this.clearSeat(seat)
  }
}
export interface Store {
  add(table: Table): void
  get(id: string): Table | undefined
  seat(token: string): { table: Table; seat: number } | undefined
  close(): void
}
export class MemoryStore implements Store {
  private tables = new Map<string, Table>()
  private tokens = new Map<string, { table: Table; seat: number }>()
  add(table: Table) {
    this.tables.set(table.id, table)
    table.tokens.forEach((token, seat) => {
      if (token) this.tokens.set(token, { table, seat })
    })
  }
  get(id: string) {
    return this.tables.get(id)
  }
  seat(token: string) {
    return this.tokens.get(token)
  }
  close() {
    for (const table of this.tables.values()) table.close()
  }
}
