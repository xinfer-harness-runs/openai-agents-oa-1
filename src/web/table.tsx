import { useEffect, useMemo, useRef, useState } from 'react'
import { reconnectDelay } from '../connections.ts'
import type { Snapshot, Timeout } from '../table.ts'
import { hint, readPlay, strength } from '../rules/cards.ts'
import { tributeChoices, type Move } from '../rules/game.ts'
import { cardName, Face } from './cards.tsx'
type Warning = Timeout & { until: number }
const roles = [
  ['you', '我'],
  ['next opponent', '下家'],
  ['partner', '对家'],
  ['previous opponent', '上家'],
]
const places = [
  ['1st', '头游'],
  ['2nd', '二游'],
  ['3rd', '三游'],
  ['4th', '末游'],
]
function seatName(s: Snapshot, seat: number, zh: boolean) {
  return roles[(seat - s.seat + 4) % 4][Number(zh)]
}
function tributeText(s: Snapshot, zh: boolean) {
  const tr = s.tribute
  if (!tr) return ''
  const name = (seat: number) => seatName(s, seat, zh)
  if (tr.refused)
    return zh
      ? '抗贡：进贡方持有两张大王。'
      : 'Tribute refused. The givers hold both big jokers.'
  const lines: string[] = []
  if (!tr.exchanges.length) {
    const from = tr.givers.map(name).join(zh ? '、' : ' and ')
    const to = s
      .lastFinished!.slice(0, tr.givers.length)
      .map(name)
      .join(zh ? '、' : ' and ')
    lines.push(
      zh
        ? from + '向' + to + '进贡。'
        : 'Tribute from ' + from + ' to ' + to + '.',
    )
    for (const gift of s.gifts)
      lines.push(
        name(gift.from) +
          (zh ? ' 进贡了' : ' gave the ') +
          cardName(gift.card, zh) +
          '.',
      )
  }
  for (const x of tr.exchanges) {
    lines.push(
      zh
        ? name(x.from) +
            '向' +
            name(x.to) +
            '进贡了' +
            cardName(x.card, true) +
            '。'
        : name(x.from) +
            ' gave ' +
            name(x.to) +
            ' the ' +
            cardName(x.card, false) +
            '.',
    )
    if (x.returned)
      lines.push(
        zh
          ? name(x.to) +
              '还给' +
              name(x.from) +
              cardName(x.returned, true) +
              '。'
          : name(x.to) +
              ' returned the ' +
              cardName(x.returned, false) +
              ' to ' +
              name(x.from) +
              '.',
      )
  }
  if (s.pending.includes(s.seat)) {
    if (s.phase === 'tribute')
      lines.push(zh ? '请进贡最大的牌。' : 'Give your highest card.')
    if (s.phase === 'returnTribute')
      lines.push(
        zh
          ? '请还一张2至10；若没有，请还最小的牌。'
          : 'Return a card from 2 to 10, or your lowest if you have none.',
      )
  }
  return lines
    .map((line) => line.charAt(0).toUpperCase() + line.slice(1))
    .join(' ')
}
function warningText(s: Snapshot, w: Warning, zh: boolean) {
  const who = seatName(s, w.seat, zh)
  if (zh)
    return (
      '时间到：' +
      (w.action === 'wait'
        ? '等待' + who + '领出。'
        : who +
          { pass: '已过牌。', tribute: '已进贡。', returnTribute: '已还贡。' }[
            w.action
          ])
    )
  return (
    'Time is up: ' +
    (w.action === 'wait'
      ? 'the table is waiting for ' + who + ' to lead.'
      : who +
        {
          pass: ' passed.',
          tribute: ' gave tribute.',
          returnTribute: ' returned tribute.',
        }[w.action])
  )
}
function useSeat() {
  const [state, setState] = useState<Snapshot | null>(null),
    [warnings, setWarnings] = useState<Warning[]>([])
  const [error, setError] = useState(''),
    socket = useRef<WebSocket | null>(null)
  useEffect(() => {
    let attempt = 0
    let closed = false,
      retry: ReturnType<typeof setTimeout>,
      repeat: ReturnType<typeof setInterval>,
      audio: AudioContext | undefined
    const unlock = () => {
      audio ??= new AudioContext()
      void audio.resume().catch(() => {})
    }
    const beep = () => {
      audio ??= new AudioContext()
      void audio.resume().catch(() => {})
      const tone = audio.createOscillator(),
        volume = audio.createGain()
      volume.gain.setValueAtTime(0.09, audio.currentTime)
      volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.32)
      tone.frequency.value = 740
      tone.connect(volume)
      volume.connect(audio.destination)
      tone.start()
      tone.stop(audio.currentTime + 0.32)
    }
    document.addEventListener('pointerdown', unlock)
    document.addEventListener('keydown', unlock)
    function connect() {
      const token = new URLSearchParams(location.search).get('token') ?? ''
      const ws = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') +
          location.host +
          '/ws?token=' +
          encodeURIComponent(token),
      )
      socket.current = ws
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data)
        if (msg.type === 'error') {
          setError(msg.code)
          return
        }
        attempt = 0
        const s = msg as Snapshot
        clearInterval(repeat)
        setState(s)
        setError('')
        if (s.timeout) {
          const warning = { ...s.timeout, until: Date.now() + 3300 }
          setWarnings((previous) => [
            ...previous.filter(
              (w) =>
                w.until > Date.now() &&
                (w.action !== warning.action || w.seat !== warning.seat),
            ),
            warning,
          ])
          if (s.timeout.seat === s.seat) {
            beep()
            if (s.timeout.action === 'wait')
              repeat = setInterval(beep, s.clockSeconds * 1000)
          }
        }
      }
      ws.onclose = (e) => {
        if (closed) return
        clearInterval(repeat)
        setError(e.code === 1008 ? 'token' : 'disconnected')
        if (e.code !== 1008)
          retry = setTimeout(connect, reconnectDelay(attempt++))
      }
    }
    connect()
    return () => {
      closed = true
      clearTimeout(retry)
      clearInterval(repeat)
      socket.current?.close()
      document.removeEventListener('pointerdown', unlock)
      document.removeEventListener('keydown', unlock)
      void audio?.close()
    }
  }, [])
  const send = (move: Move) => {
    if (socket.current?.readyState === WebSocket.OPEN)
      socket.current.send(JSON.stringify(move))
  }
  return { state, warnings, error, send }
}
export function WebTable({ zh }: { zh: boolean }) {
  const { state: s, warnings, error, send } = useSeat()
  const [selected, select] = useState<number[]>([]),
    [now, tick] = useState(Date.now)
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 200)
    return () => clearInterval(id)
  }, [])
  const hand = useMemo(
    () =>
      s
        ? [...s.hand].sort(
            (a, b) =>
              strength(a, s.handLevel!) - strength(b, s.handLevel!) ||
              a.localeCompare(b),
          )
        : [],
    [s],
  )
  const identity = s?.hand.join(' '),
    phase = s?.phase
  useEffect(() => select([]), [identity, phase])
  const t = (en: string, cn: string) => (zh ? cn : en)
  if (!s)
    return (
      <main className="loading">
        {error
          ? t('Seat unavailable', '座位不可用')
          : t('Connecting to the table…', '正在连接牌桌…')}
      </main>
    )
  const mine = s.pending.includes(s.seat),
    exchange = s.phase === 'tribute' || s.phase === 'returnTribute'
  const eligible = exchange
    ? tributeChoices(hand, s.handLevel!, s.phase === 'returnTribute')
    : []
  const cards = selected.map((i) => hand[i]).filter(Boolean)
  const legal =
    mine &&
    (exchange
      ? cards.length === 1 && eligible.includes(cards[0])
      : s.phase === 'play' && !!readPlay(cards, s.handLevel!, s.reading))
  const play = () => {
    if (!legal) return
    send(
      s.phase === 'tribute' || s.phase === 'returnTribute'
        ? { type: s.phase, card: cards[0] }
        : { type: 'play', cards },
    )
    select([])
  }
  const pickHint = () => {
    const wanted = exchange
      ? eligible.slice(0, 1)
      : hint(hand, s.handLevel!, s.reading)
    const indices: number[] = []
    for (const c of wanted)
      indices.push(
        hand.findIndex((code, i) => code === c && !indices.includes(i)),
      )
    select(indices)
  }
  const turn =
    s.phase === 'handOver'
      ? t('Hand over', '本局结束')
      : s.phase === 'matchOver'
        ? t('Match over', '比赛结束')
        : mine
          ? t('Your turn', '轮到你出牌')
          : s.phase === 'waiting'
            ? t('Waiting to deal', '等待发牌')
            : s.pending.map((seat) => seatName(s, seat, zh)).join(' / ') +
              t(' to play', '行动')
  const me = s.seat % 2
  const received = s.hasPlayed
    ? []
    : (s.tribute?.exchanges.flatMap((x) =>
        x.to === s.seat
          ? [x.card]
          : x.from === s.seat && x.returned
            ? [x.returned]
            : [],
      ) ?? [])
  const visibleWarnings = warnings.filter(
    (w) =>
      w.until > now ||
      (w.action === 'wait' &&
        s.timeout?.action === 'wait' &&
        s.timeout.seat === w.seat),
  )
  return (
    <main className="playpage">
      <div className="score">
        <div>
          <span className="light" />{' '}
          <strong role="status" aria-label={t('turn', '回合')}>
            {turn}
          </strong>
        </div>
        <span role="status" aria-label={t('levels', '级别')}>
          {zh
            ? '我方：' + s.levels[me] + '。对方：' + s.levels[1 - me] + '。'
            : 'Your team: ' +
              s.levels[me] +
              '. Other team: ' +
              s.levels[1 - me] +
              '.'}
        </span>
        <span
          className="clock"
          role="timer"
          aria-label={t('time left', '剩余时间')}
        >
          {s.deadline !== null
            ? Math.max(0, Math.ceil((s.deadline - now) / 1000))
            : '—'}
        </span>
      </div>
      <div className="felt">
        <div className="felt-mark" aria-hidden="true">
          ♧
        </div>
        {[0, 1, 2, 3].map((offset) => {
          const seat = (s.seat + offset) % 4,
            label = seatName(s, seat, zh)
          const last = s.lastPlays[seat],
            gift = s.gifts.find((x) => x.from === seat)?.card,
            returned = s.tribute?.exchanges.find((x) => x.to === seat)?.returned
          const shown =
            last && last !== 'pass'
              ? last.cards
              : !s.hasPlayed
                ? [gift, returned].filter((c): c is string => !!c)
                : []
          const order = s.finished.includes(seat)
            ? s.finished
            : !s.hasPlayed
              ? s.lastFinished
              : null
          const place = order?.indexOf(seat) ?? -1
          return (
            <section
              aria-label={label}
              key={offset}
              className={
                'seat seat' +
                offset +
                (s.pending.includes(seat) ? ' active' : '')
              }
            >
              <div className="seathead">
                <strong>{label}</strong>
                {place >= 0 && <em>{places[place][Number(zh)]}</em>}
              </div>
              <span className="count">
                {s.cardsLeft[seat]}
                {zh ? '张' : s.cardsLeft[seat] === 1 ? ' card' : ' cards'}
              </span>
              {s.names[seat] && (
                <small className="displayname">{s.names[seat]}</small>
              )}
              <div className="played">
                {last === 'pass'
                  ? t('Pass', '过')
                  : shown.map((code, i) => (
                      <span
                        className="mini"
                        role="img"
                        aria-label={cardName(code, zh)}
                        key={i}
                      >
                        <Face code={code} />
                      </span>
                    ))}
              </div>
            </section>
          )
        })}
      </div>
      <div className="actions">
        <button className="primary" disabled={!legal} onClick={play}>
          {t('Play', '出牌')}
        </button>
        <button
          disabled={!mine || s.phase !== 'play' || !s.trick.top}
          onClick={() => {
            send({ type: 'pass' })
            select([])
          }}
        >
          {t('Pass', '过')}
        </button>
        <button disabled={!mine} onClick={pickHint}>
          {t('Hint', '提示')}
        </button>
      </div>
      <section className="hand" aria-label={t('your hand', '我的手牌')}>
        <div className="handtitle">
          <h2>{t('Your hand', '我的手牌')}</h2>
          <span>{s.hand.length} / 27</span>
        </div>
        <div className="handgrid">
          {hand.map((code, i) => {
            const marked =
              received.includes(code) && hand.lastIndexOf(code) === i
            return (
              <button
                aria-label={cardName(code, zh)}
                aria-pressed={selected.includes(i)}
                disabled={exchange && (!mine || !eligible.includes(code))}
                title={
                  marked
                    ? t('Received in tribute', '收到的牌')
                    : cardName(code, zh)
                }
                className={'card' + (marked ? ' received' : '')}
                key={i}
                onClick={() =>
                  select((v) =>
                    v.includes(i)
                      ? v.filter((j) => j !== i)
                      : exchange
                        ? [i]
                        : [...v, i],
                  )
                }
              >
                <Face code={code} />
              </button>
            )
          })}
        </div>
      </section>
      {s.tribute && (!s.exchangeEnded || now - s.exchangeEnded < 31000) && (
        <aside
          className="exchange"
          role="status"
          aria-label={t('tribute', '进贡')}
        >
          {tributeText(s, zh)}
        </aside>
      )}
      {visibleWarnings.length > 0 && (
        <aside className="toast" role="alert">
          {visibleWarnings.map((w) => (
            <div key={w.seat + w.action}>{warningText(s, w, zh)}</div>
          ))}
        </aside>
      )}
      {error && (
        <p role="alert">
          {error === 'disconnected'
            ? t('Reconnecting…', '正在重新连接…')
            : t('Move could not be accepted.', '未能接受出牌。')}
        </p>
      )}
      {s.winner !== null && (
        <p>
          {s.winner === me
            ? t('Your team won the match.', '我方获胜。')
            : t('The other team won the match.', '对方获胜。')}
        </p>
      )}
    </main>
  )
}
