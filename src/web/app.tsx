import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HomeActions, AccountPage, PrivateTable } from './account-pages.tsx'
import { About } from './about.tsx'
import { WebTable } from './table.tsx'
import './style.css'
function Home({ zh }: { zh: boolean }) {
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
          <HomeActions zh={zh} />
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
      {['/signup', '/signin', '/forgot-password'].includes(path) ? (
        <AccountPage zh={zh} path={path} />
      ) : path.startsWith('/tables/') ? (
        <PrivateTable zh={zh} />
      ) : path === '/about' ? (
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
