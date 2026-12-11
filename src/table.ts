import { randomUUID } from 'node:crypto'
import { modelPlayer } from './model.ts'
import { deck, hint, ranks, shuffled, strength } from './rules/cards.ts'
import { Game, seats, tributeChoices, type Move } from './rules/game.ts'
export type Options = {
  seats: ('open' | 'bot' | 'model' | { userId: string })[]
  roomVoice?: boolean
  aiModel?: string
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
    o.seats.every(
      (s) =>
        s === 'open' ||
        s === 'bot' ||
        s === 'model' ||
        (s && typeof s === 'object' && typeof s.userId === 'string'),
    ) &&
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
  id: string = randomUUID()
  matchId = randomUUID()
  tokens: (string | null)[]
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
    this.tokens = options.seats.map((s) =>
      s === 'open' || typeof s === 'object' ? randomUUID() : null,
    )
    this.game = new Game(options.levels, options.levelTeam)
    this.nextDeck = options.deck
  }
  private tail: Promise<unknown> = Promise.resolve()
  closed = false
  constructorState() {
    return {
      id: this.id,
      matchId: this.matchId,
      tokens: this.tokens,
      options: this.options,
      manual: this.manual,
      displayName: this.displayName,
      game: this.game,
      timeout: this.timeout,
      exchangeEnded: this.exchangeEnded,
      nextDeck: this.nextDeck,
    }
  }
  save: () => Promise<void> = async () => {}
  static restore(state: ReturnType<Table['constructorState']>) {
    const t = new Table(state.options, state.manual, state.displayName)
    Object.assign(t, {
      id: state.id,
      matchId: state.matchId,
      tokens: state.tokens,
      nextDeck: state.nextDeck,
      exchangeEnded: state.exchangeEnded,
      timeout: state.timeout?.action === 'wait' ? null : state.timeout,
    })
    Object.assign(t.game, state.game)
    return t
  }
  resume() {
    this.update()
  }
  run<T>(operation: () => Promise<T>) {
    const result = this.tail.then(operation)
    this.tail = result.catch(() => {})
    return result
  }
  drained() {
    return this.tail
  }
  async start() {
    return this.run(async () => {
      if (this.closed) return

      this.game.start(
        this.nextDeck ?? shuffled(),
        this.options.firstLeader ?? Math.floor(Math.random() * 4),
      )
      this.nextDeck = undefined
      this.timeout = null
      this.exchangeEnded = this.game.tribute?.refused ? Date.now() : null
      await this.save()
      this.update()
    })
  }
  snapshot(seat: number) {
    const g = this.game
    return {
      type: 'state' as const,
      ...(this.options.roomVoice && !this.manual ? { roomVoice: true } : {}),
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
  receive(seat: number, raw: string) {
    return this.run(() => this.apply(seat, raw))
  }
  private async apply(
    seat: number,
    raw: string,
    timeout: Timeout | null = null,
  ) {
    if (this.closed) return 'notYourTurn'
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
    await this.save()
    this.update()
    return null
  }
  private clearSeat(s: number) {
    clearTimeout(this.clocks.get(s)?.timer)
    clearTimeout(this.botTimers.get(s))
    this.clocks.delete(s)
    this.botTimers.delete(s)
  }
  private async expire(seat: number) {
    const s = this.snapshot(seat)
    if (s.phase === 'play' && !s.trick.top) {
      if (this.options.seats[seat] === 'model') {
        const lowest = [...s.hand].sort(
          (a, b) => strength(a, s.handLevel!) - strength(b, s.handLevel!),
        )[0]
        await this.apply(
          seat,
          JSON.stringify({ type: 'play', cards: [lowest] }),
        )
        return
      }
      this.timeout = { seat, action: 'wait' }
      await this.save()
      this.publish()
    } else {
      const move = s.phase === 'play' ? { type: 'pass' as const } : suggest(s)
      await this.apply(seat, JSON.stringify(move), {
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
    if (this.closed) return
    for (const seat of this.game.pending) {
      if (this.clocks.has(seat)) continue
      const ms = (this.options.clockSeconds ?? 30) * 1000
      const guarded = (action: () => Promise<unknown>) =>
        this.run(async () => {
          if (!this.closed && this.clocks.get(seat)?.timer === timer)
            await action()
        })
      const timer: NodeJS.Timeout = setTimeout(
        () => guarded(() => this.expire(seat)),
        ms,
      )
      this.clocks.set(seat, {
        deadline: Date.now() + ms,
        timer,
      })
      if (this.options.seats[seat] === 'model') {
        const request = modelPlayer(
          this.options.aiModel ?? process.env.AI_MODEL ?? '',
        )
        const act = async () => {
          const state = this.snapshot(seat)
          const remaining = Math.max(1, state.deadline! - Date.now())
          const raw = await request(
            state,
            AbortSignal.timeout(remaining),
          ).catch(() => '')
          await guarded(async () => {
            if (Date.now() >= state.deadline! || (await this.apply(seat, raw)))
              await this.expire(seat)
          })
        }
        this.botTimers.set(
          seat,
          setTimeout(act, this.options.botDelayMs ?? 800),
        )
      }
      if (this.options.seats[seat] === 'bot') {
        this.botTimers.set(
          seat,
          setTimeout(
            () =>
              guarded(async () => {
                const move = suggest(this.snapshot(seat))
                await this.apply(seat, JSON.stringify(move))
              }),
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
    this.closed = true
    clearTimeout(this.autoDeal)
    for (const seat of seats) this.clearSeat(seat)
  }
}
export interface Store {
  add(table: Table): Promise<void> | void
  get(id: string): Table | undefined
  seat(token: string): { table: Table; seat: number } | undefined
  close(): Promise<void> | void
}
export class MemoryStore implements Store {
  protected tables = new Map<string, Table>()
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
