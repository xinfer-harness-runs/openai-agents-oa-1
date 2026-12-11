import { suggest, type Snapshot } from './table.ts'

export type ModelPlayer = (
  state: Snapshot,
  signal: AbortSignal,
) => Promise<string>
export function modelPlayer(name: string): ModelPlayer {
  if (name === 'fake') return async (state) => JSON.stringify(suggest(state))
  if (name === 'fake-illegal')
    return async () => JSON.stringify({ type: 'play', cards: [] })
  return async (state, signal) => {
    const key = process.env.ANTHROPIC_API_KEY
    if (!key || !name) throw Error('Model credentials or model name missing')
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: name,
        max_tokens: 256,
        system:
          'Play Guandan as the indicated seat. Choose a legal move. Answer only with a JSON object: {"type":"play","cards":[...]}, {"type":"pass"}, or a tribute or returnTribute with a card field. The suggested move is legal.',
        messages: [
          {
            role: 'user',
            content: JSON.stringify({ state, suggestion: suggest(state) }),
          },
        ],
      }),
    })
    if (!response.ok) throw Error('Model request failed')
    const result = await response.json()
    return (
      result.content.find((part: { type: string }) => part.type === 'text')
        ?.text ?? ''
    )
  }
}
