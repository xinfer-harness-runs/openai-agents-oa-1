import { rankOf } from '../rules/cards.ts'
const suits: Record<string, [string, string, string]> = {
  S: ['♠', 'spades', '黑桃'],
  H: ['♥', 'hearts', '红桃'],
  D: ['♦', 'diamonds', '方块'],
  C: ['♣', 'clubs', '梅花'],
}
const names: Record<string, string> = {
  A: 'ace',
  J: 'jack',
  Q: 'queen',
  K: 'king',
}
export function cardName(code: string, zh: boolean) {
  if (code === 'BJ') return zh ? '大王' : 'big joker'
  if (code === 'SJ') return zh ? '小王' : 'small joker'
  const rank = rankOf(code),
    suit = suits[code.at(-1)!]
  return zh ? suit[2] + rank : (names[rank] ?? rank) + ' of ' + suit[1]
}
export function Face({ code }: { code: string }) {
  const joker = code === 'BJ' || code === 'SJ',
    suit = code.at(-1)!
  return (
    <span
      className={
        'face ' +
        (joker ? 'joker ' : '') +
        (['H', 'D'].includes(suit) || code === 'BJ' ? 'red' : 'black')
      }
    >
      <b>{joker ? 'JOKER' : rankOf(code)}</b>
      <span>{joker ? '★' : suits[suit][0]}</span>
    </span>
  )
}
