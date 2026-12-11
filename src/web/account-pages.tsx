import { useEffect, useState, useRef, type FormEvent } from 'react'

export async function api(path: string, body?: unknown) {
  const token = localStorage.getItem('session')
  const response = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    if (response.status === 401 && token && path !== 'signin') {
      localStorage.removeItem('session')
      location.assign('/signin')
    }
    throw response.status
  }
  return response.json()
}
function errorMessage(status: unknown, zh: boolean) {
  const messages: Record<string, string[]> = {
    400: [
      'Check your details or request a new code.',
      '请检查输入的信息或重新获取验证码。',
    ],
    401: ['The email or password is incorrect.', '邮箱或密码错误。'],
    403: [
      'Access denied. Check your confirmation or verification.',
      '未获授权，请检查账户和验证状态。',
    ],
    404: ['Account or table could not be found.', '找不到账户或牌桌。'],
    409: ['This email or seat is already taken.', '该邮箱或座位已被使用。'],
    429: [
      'Invitation limit reached. Try again later.',
      '邀请已达上限，请稍后重试。',
    ],
  }
  return (messages[String(status)] ?? [
    'Request failed. Please try again.',
    '请求失败，请重试。',
  ])[Number(zh)]
}
type Config = { email: boolean; siteKey: string }
function useConfig() {
  const [config, setConfig] = useState<Config>()
  useEffect(() => {
    api('config')
      .then(setConfig)
      .catch(() => {})
  }, [])
  return config
}
type WidgetApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string
  remove: (id: string) => void
}
declare global {
  interface Window {
    turnstile?: WidgetApi
  }
}
function HumanCheck({ siteKey, zh }: { siteKey: string; zh: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!siteKey) return
    let script = document.querySelector<HTMLScriptElement>(
      'script[data-turnstile]',
    )
    if (!script) {
      script = document.createElement('script')
      script.dataset.turnstile = '1'
      script.src =
        'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      document.head.appendChild(script)
    }
    let id: string | undefined
    const render = () => {
      if (ref.current && window.turnstile)
        id = window.turnstile.render(ref.current, {
          sitekey: siteKey,
          language: zh ? 'zh-cn' : 'en',
        })
    }
    if (window.turnstile) render()
    else script.addEventListener('load', render)
    return () => {
      script.removeEventListener('load', render)
      if (id !== undefined) window.turnstile?.remove(id)
    }
  }, [siteKey, zh])
  return <div ref={ref} />
}
export function AccountPage({ zh, path }: { zh: boolean; path: string }) {
  const config = useConfig(),
    [code, setCode] = useState(false),
    [email, setEmail] = useState('')
  const [error, setError] = useState<unknown>(),
    [busy, setBusy] = useState(false),
    [challenge, reset] = useState(0)
  const signup = path === '/signup',
    forgot = path === '/forgot-password',
    t = (en: string, cn: string) => (zh ? cn : en)
  const title = signup
    ? t('Sign up', '注册')
    : forgot
      ? t('Reset password', '重置密码')
      : t('Sign in', '登录')
  const action = code
    ? signup
      ? t('Confirm', '确认')
      : title
    : forgot
      ? t('Send code', '发送验证码')
      : title
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    setError(undefined)
    try {
      const route = signup
        ? code
          ? 'signup/confirm'
          : 'signup'
        : forgot
          ? code
            ? 'password/reset'
            : 'password/forgot'
          : 'signin'
      const result = await api(route, {
        ...fields,
        email,
        turnstileToken: fields['cf-turnstile-response'],
      })
      if (!code && (forgot || (signup && config?.email))) setCode(true)
      else if (signup || forgot) location.assign('/signin')
      else {
        localStorage.setItem('session', result.token)
        location.assign('/')
      }
    } catch (status) {
      setError(status)
      reset((n) => n + 1)
    } finally {
      setBusy(false)
    }
  }
  if (!config || (forgot && !config.email)) return null
  return (
    <main className="account-panel">
      <div className="panel-intro">
        <span aria-hidden="true">♣</span>
        <h1>{title}</h1>
      </div>
      <form onSubmit={submit} className="fields">
        <label>
          {t('Email', '邮箱')}
          <input
            autoComplete="email"
            type="email"
            required
            value={email}
            readOnly={code}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {code && (
          <label>
            {t('Code', '验证码')}
            <input
              name="code"
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={6}
              required
            />
          </label>
        )}
        {((!forgot && !code) || (forgot && code)) && (
          <label>
            {forgot ? t('New password', '新密码') : t('Password', '密码')}
            <input
              type="password"
              name="password"
              autoComplete={
                signup || forgot ? 'new-password' : 'current-password'
              }
              minLength={8}
              required
            />
          </label>
        )}
        {signup && !code && (
          <label>
            {t('Display name', '昵称')}
            <input
              name="displayName"
              autoComplete="nickname"
              maxLength={48}
              required
            />
          </label>
        )}
        {!code && config.siteKey && (
          <HumanCheck key={challenge} siteKey={config.siteKey} zh={zh} />
        )}
        {error !== undefined && <p role="alert">{errorMessage(error, zh)}</p>}
        <button className="start" disabled={busy}>
          {action}
        </button>
      </form>
      <div className="account-links">
        <a href={signup || forgot ? '/signin' : '/signup'}>
          {signup || forgot ? t('Sign in', '登录') : t('Sign up', '注册')}
        </a>
        {!signup && !forgot && config.email && (
          <a href="/forgot-password">{t('Forgot password?', '忘记密码？')}</a>
        )}
      </div>
    </main>
  )
}
type Invitation = { tableId: string; creatorName: string }
export function HomeActions({ zh }: { zh: boolean }) {
  const [invitations, setInvitations] = useState<Invitation[]>([]),
    [error, setError] = useState<unknown>(),
    [busy, setBusy] = useState(false)
  const signed = Boolean(localStorage.getItem('session'))
  useEffect(() => {
    if (!signed) return
    const refresh = () =>
      api('invitations').then(setInvitations).catch(setError)
    void refresh()
    const timer = setInterval(refresh, 2500)
    return () => clearInterval(timer)
  }, [signed])
  async function start(practice: boolean) {
    setBusy(true)
    try {
      const table = await api(
        practice ? 'practice' : 'tables',
        practice ? {} : { private: true },
      )
      location.assign(
        practice
          ? '/play/' + table.tableId + '?token=' + table.seatToken
          : '/tables/' + table.tableId,
      )
    } catch (status) {
      setError(status)
      setBusy(false)
    }
  }
  if (!signed)
    return (
      <div className="account-links">
        <a className="start" href="/signin">
          {zh ? '登录' : 'Sign in'}
        </a>
        <a href="/signup">{zh ? '注册' : 'Sign up'}</a>
      </div>
    )
  return (
    <div className="fields">
      <button className="start" disabled={busy} onClick={() => start(true)}>
        {zh ? '和三个机器人开一桌' : 'Start a table with three bots'}
      </button>
      <button
        className="secondary"
        disabled={busy}
        onClick={() => start(false)}
      >
        {zh ? '创建私人牌桌' : 'Create private table'}
      </button>
      <h2>{zh ? '收到的邀请' : 'Invitations'}</h2>
      <ul aria-label={zh ? '收到的邀请' : 'Invitations'} className="invites">
        {invitations.map((i) => (
          <li key={i.tableId}>
            <a href={'/tables/' + i.tableId}>{i.creatorName}</a>
          </li>
        ))}
      </ul>
      {!invitations.length && (
        <small>{zh ? '暂无邀请' : 'No invitations yet.'}</small>
      )}
      {error !== undefined && <p role="alert">{errorMessage(error, zh)}</p>}
    </div>
  )
}
type Lobby = {
  owner: boolean
  seat: number
  seatToken?: string
  matchId?: string
  seats: ({ kind: string; name?: string } | null)[]
}
export function PrivateTable({ zh }: { zh: boolean }) {
  const path = location.pathname.slice(1),
    config = useConfig(),
    [lobby, setLobby] = useState<Lobby>()
  const [revision, refresh] = useState(0),
    [challenge, reset] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(),
    [sent, setSent] = useState(false)
  useEffect(() => {
    if (!localStorage.getItem('session')) {
      location.assign('/signin')
      return
    }
    let active = true
    const load = async () => {
      try {
        const data: Lobby = await api(path)
        if (!active) return
        if (data.matchId && data.seatToken)
          location.replace(
            '/play/' + path.split('/')[1] + '?token=' + data.seatToken,
          )
        else setLobby(data)
      } catch (status) {
        if (active) setError(status)
      }
    }
    void load()
    const timer = setInterval(load, 800)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [path, revision])
  const t = (en: string, cn: string) => (zh ? cn : en)
  async function act(action: string, data = {}) {
    setBusy(true)
    setError(undefined)
    setSent(false)
    try {
      await api(path + '/' + action, data)
      refresh((n) => n + 1)
      setSent(action === 'invite')
    } catch (status) {
      setError(status)
    } finally {
      setBusy(false)
      if (action === 'invite') reset((n) => n + 1)
    }
  }
  const empty = lobby?.seats.findIndex((s) => !s) ?? -1
  return (
    <main className="account-panel">
      <div className="panel-intro">
        <span aria-hidden="true">♦</span>
        <h1>{t('Private table', '私人牌桌')}</h1>
      </div>
      {lobby && (
        <>
          <ol aria-label={t('seats', '座位')} className="seat-list">
            {lobby.seats.map((s, i) => (
              <li key={i}>
                <span>
                  {t('Seat ', '座位 ')}
                  {i + 1}
                </span>
                <strong>
                  {s?.name ??
                    (s?.kind === 'bot'
                      ? t('bot', '机器人')
                      : s
                        ? t('AI player', 'AI玩家')
                        : t('empty', '空位'))}
                </strong>
              </li>
            ))}
          </ol>
          {lobby.owner ? (
            <>
              <form
                className="fields"
                onSubmit={(e) => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  void act('invite', {
                    email: f.get('email'),
                    turnstileToken: f.get('cf-turnstile-response'),
                  })
                }}
              >
                <label>
                  {t('Invite by email', '邮箱邀请')}
                  <input type="email" name="email" required />
                </label>
                {config?.email && config.siteKey && (
                  <HumanCheck
                    key={challenge}
                    siteKey={config.siteKey}
                    zh={zh}
                  />
                )}
                <button className="secondary" disabled={busy}>
                  {t('Invite', '邀请')}
                </button>
              </form>
              {sent && (
                <p role="status">{t('Invitation sent.', '邀请已发送。')}</p>
              )}
              <div className="lobby-controls">
                <button
                  className="secondary"
                  disabled={busy || empty < 0}
                  onClick={() => act('seats/' + empty + '/ai', { kind: 'bot' })}
                >
                  {t('Add bot', '添加机器人')}
                </button>
                <button
                  className="secondary"
                  disabled={busy || empty < 0}
                  onClick={() =>
                    act('seats/' + empty + '/ai', { kind: 'model' })
                  }
                >
                  {t('Add AI player', '添加AI玩家')}
                </button>
                <button
                  className="start"
                  disabled={busy || empty >= 0}
                  onClick={() => act('start')}
                >
                  {t('Start match', '开始比赛')}
                </button>
              </div>
            </>
          ) : lobby.seat < 0 ? (
            <button
              className="start"
              disabled={busy}
              onClick={() => act('join')}
            >
              {t('Join', '加入')}
            </button>
          ) : (
            <p role="status">
              {t('Waiting for the host to start.', '等待桌主开始比赛。')}
            </p>
          )}
        </>
      )}
      {error !== undefined && <p role="alert">{errorMessage(error, zh)}</p>}
    </main>
  )
}
