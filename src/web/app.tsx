import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { About } from './about.tsx'
import { WebTable } from './table.tsx'
import './style.css'
function Home({ zh }: { zh: boolean }) {
  const [name, setName] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false)
  async function start(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(false)
    try {
      const r = await fetch('/api/practice', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ displayName: name }),
      })
      if (!r.ok) throw Error()
      const table = await r.json()
      location.assign('/play/' + table.tableId + '?token=' + table.seatToken)
    } catch {
      setError(true)
      setBusy(false)
    }
  }
  return (
    <main className="lobby">
      <div className="hero">
        <div className="intro">
          <span className="suitline" aria-hidden="true">
            ♠ <i>♥</i> ♣ <i>♦</i>
          </span>
          <h1>
            {zh ? '掼蛋' : 'Guandan'}
            <i>.</i>
          </h1>
          <p>
            {zh
              ? '与对家携手，从2打到A。'
              : 'Team up across the table and play your way from 2 to ace.'}
          </p>
          <form onSubmit={start}>
            <label htmlFor="nickname">{zh ? '昵称' : 'Display name'}</label>
            <input
              id="nickname"
              maxLength={48}
              autoComplete="nickname"
              value={name}
              placeholder={zh ? '你的名字' : 'Your name'}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="start" disabled={busy}>
              {zh ? '和三个机器人开一桌' : 'Start a table with three bots'}{' '}
              <span aria-hidden="true">↗</span>
            </button>
            {error && (
              <span role="alert">
                {zh
                  ? '开桌失败，请重试。'
                  : 'Could not open the table. Please try again.'}
              </span>
            )}
          </form>
        </div>
        <div className="poster" aria-hidden="true">
          <span className="poster-suit ps1">✦</span>
          <span className="poster-suit ps2">✦</span>
          <div className="fan">
            {['♣', '♠', '♥'].map((pip, i) => (
              <div key={pip} className={'paper paper' + i}>
                <div className="corner">
                  {['K', 'A', '2'][i]}
                  <small>{pip}</small>
                </div>
                <div className="engraving">
                  <span>{pip}</span>
                </div>
                <div className="corner reverse">
                  {['K', 'A', '2'][i]}
                  <small>{pip}</small>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="facts">
        {[
          ['4', 'Players', '人同桌'],
          ['2', 'Teams', '支队伍'],
          ['108', 'Cards', '张牌'],
        ].map(([n, en, cn]) => (
          <div key={n}>
            <b>{n}</b>
            <span>{zh ? cn : en}</span>
          </div>
        ))}
      </div>
    </main>
  )
}
function App() {
  const [zh, setZh] = useState(
    () => localStorage.getItem('language') === 'zh-CN',
  )
  useEffect(() => {
    document.documentElement.lang = zh ? 'zh-CN' : 'en'
    document.title = zh ? '掼蛋牌桌' : 'Guandan Table'
  }, [zh])
  const path = location.pathname
  return (
    <>
      <header>
        <a className="brand" href="/">
          <span aria-hidden="true">♣</span>
          {zh ? '掼蛋牌桌' : 'Guandan Table'}
        </a>
        <nav>
          <a href="/about">{zh ? '关于' : 'About'}</a>
          <button
            className="language"
            onClick={() => {
              localStorage.setItem('language', zh ? 'en' : 'zh-CN')
              setZh(!zh)
            }}
          >
            {zh ? 'English' : '中文'}
          </button>
        </nav>
      </header>
      {path === '/about' ? (
        <About zh={zh} />
      ) : path.startsWith('/play/') ? (
        <WebTable zh={zh} />
      ) : (
        <Home zh={zh} />
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
