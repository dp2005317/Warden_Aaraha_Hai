import { useEffect, useRef, useState, type ReactNode } from 'react'
import QRCode from 'qrcode'
import gsap from 'gsap'
import { RULES, clockLabel, difficulties, roundTimes, objectives, type Role } from '../../../shared/game'
import { items } from '../../../shared/scene'
import { invite, navigate, leave, socket, useSession, set } from '../stores/session'
import { keyName, useSettings } from '../stores/settings'
import { Exhibit } from './Exhibit'
import { Settings } from './Settings'
import { loading, preload } from '../game/assets'
import { unlock } from '../game/audio'

const back = () => navigate('menu')
export function Page({
  title,
  photo,
  children,
  close = back,
  eyebrow = 'Block C   /   Hostel Escape',
  wide = false,
}: {
  title: string
  photo: string
  children: ReactNode
  close?: (() => void) | null
  eyebrow?: string
  wide?: boolean
}) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    gsap.fromTo(
      ref.current,
      { opacity: 0, x: -14 },
      { opacity: 1, x: 0, duration: 0.36, clearProps: 'transform' },
    )
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && close) close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])
  return (
    <div
      className={'page ' + (wide ? 'wide' : '')}
      style={{ backgroundImage: 'url(/art/' + photo + '.png)' }}
    >
      <section ref={ref}>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {children}
        {close && (
          <button className="back" onClick={close}>
            <kbd>Esc</kbd> Back
          </button>
        )}
      </section>
    </div>
  )
}
export function Loading() {
  const { progress, error } = loading()
  return error ? (
    <button className="issue" onClick={() => void preload()}>
      {error}
    </button>
  ) : progress < 100 ? (
    <div className="load">
      <div className="flex justify-between">
        <span>Loading Block C</span>
        <span>{progress}%</span>
      </div>
      <i style={{ width: progress + '%' }} />
    </div>
  ) : null
}
export function Entry() {
  const { touch, bindings } = useSettings()
  const { screen, waiting, issue, connected } = useSession()
  const practice = screen === 'practice',
    join = screen === 'join'
  const [name, setName] = useState(''),
    [six, setSix] = useState(false),
    [thirdPerson, allowThird] = useState(false),
    [code, setCode] = useState(invite),
    [level, levelSet] = useState(practice ? 1 : 2)
  const progress = loading((s) => s.progress)
  useEffect(() => {
    socket.connect()
    void preload()
  }, [])
  return (
    <Page
      title={practice ? 'Practice' : join ? 'Join room' : 'Create room'}
      photo={practice ? 'hostel-room-night' : join ? 'corridor-warden-silhouette' : 'room-inspection'}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          unlock()
          if (waiting || !connected || (practice && progress !== 100)) return
          set({ waiting: true, issue: '' })
          socket.emit('enter', {
            mode: screen,
            six,
            thirdPerson,
            name: practice ? 'You' : name,
            code,
            difficulty: difficulties[level],
          })
        }}
      >
        {practice ? (
          <>
            <p>
              Find eight items. Each new find adds 10 seconds. Push the Warden for his key and run past Room
              210 to escape.{' '}
              {touch
                ? 'Tap TPP for shoulder view and the arrows to swap sides.'
                : 'Press ' +
                  keyName(bindings.Camera) +
                  ' for shoulder view and ' +
                  keyName(bindings.Shoulder) +
                  ' to swap sides.'}
            </p>
          </>
        ) : (
          <>
            <label className="caption">
              Nickname
              <input
                required
                autoFocus
                maxLength={18}
                placeholder="Enter your name"
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {join ? (
              <label className="caption">
                Room code
                <input
                  placeholder="5-character code"
                  autoComplete="off"
                  value={code}
                  maxLength={5}
                  required
                  minLength={5}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                />
              </label>
            ) : (
              <>
                <p>Invite {six ? 'five' : 'four'} friends. One will play the Warden and one the Saboteur.</p>
                <label className="flex items-center gap-3 my-3">
                  <input type="checkbox" checked={six} onChange={(e) => setSix(e.target.checked)} />
                  Six players
                </label>
                <label className="flex items-center gap-3 mb-5">
                  <input
                    type="checkbox"
                    checked={thirdPerson}
                    onChange={(e) => allowThird(e.target.checked)}
                  />
                  Allow shoulder camera {!touch && '(' + keyName(bindings.Camera) + ')'}
                </label>
              </>
            )}
          </>
        )}
        {!join && (
          <fieldset className="roundLength">
            <legend className="caption">{practice ? 'Warden difficulty' : 'Round difficulty'}</legend>
            <div className="preset">
              {difficulties.map((l, i) => (
                <button
                  key={l}
                  aria-label={l}
                  aria-pressed={i === level}
                  type="button"
                  onClick={() => levelSet(i)}
                  className={i === level ? 'selected' : ''}
                >
                  {l}
                  <span>{clockLabel(roundTimes[l])}</span>
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {issue && (
          <div className="issue" role="alert">
            {issue}
          </div>
        )}
        {practice && <Loading />}
        <button className="primary" disabled={waiting || !connected || (practice && progress !== 100)}>
          {!connected
            ? 'Connecting…'
            : waiting
              ? 'Please wait…'
              : practice
                ? 'Start practice'
                : join
                  ? 'Join room'
                  : 'Create room'}
        </button>
      </form>
    </Page>
  )
}
export function Lobby() {
  const { lobby: l, id, connected, issue } = useSession(),
    [qr, setQr] = useState(''),
    [copy, label] = useState('Copy link')
  const progress = loading((s) => s.progress),
    ready = l!.players.find((p) => p.id === id)?.ready
  useEffect(() => {
    void QRCode.toDataURL(l!.link, {
      width: 220,
      margin: 2,
      color: { dark: '#150b08', light: '#eddfc6' },
    }).then(setQr)
  }, [l!.link])
  useEffect(() => {
    void preload()
  }, [])
  if (l?.practice) return null
  const canStart =
    connected && l!.players.length === l!.capacity && l!.players.every((p) => p.ready && p.online)
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(l!.link)
      label('Copied')
    } catch {
      const node = document.createElement('textarea')
      node.value = l!.link
      document.body.append(node)
      node.select()
      const ok = document.execCommand('copy')
      node.remove()
      label(ok ? 'Copied' : 'Select link below')
    }
    setTimeout(() => label('Copy link'), 2500)
  }
  return (
    <Page
      title="Hostel Escape"
      photo="corridor-warden-silhouette"
      eyebrow={'Block C   /   ' + (connected ? 'Connected' : 'Reconnecting')}
      close={null}
      wide
    >
      <div className="lobby">
        <div>
          <div className="caption">Room code</div>
          <div className="code">{l!.code}</div>
          <button className="ghost" onClick={copyLink}>
            {copy}
          </button>
          <div className="link">{l!.link}</div>
        </div>
        {qr && <img width="125" height="125" src={qr} alt="QR code to join this room" />}
      </div>
      <div className="caption">
        {l!.difficulty} · {clockLabel(roundTimes[l!.difficulty])}　/　Players　
        {l!.players.filter((p) => p.online).length} / {l!.capacity}{' '}
        {l!.thirdPerson ? ' · Shoulder camera allowed' : ''}
      </div>
      {l!.players.map((p) => (
        <div key={p.id} className="line">
          <span>
            {p.name}
            {id === p.id ? ' (you)' : ''} {p.id === l!.host && <small>Host</small>}
          </span>
          <b>{!p.online ? 'Disconnected' : p.ready ? 'Ready' : 'Waiting'}</b>
        </div>
      ))}
      <p>
        {l!.players.length < l!.capacity
          ? 'Waiting for the remaining players.'
          : canStart
            ? 'All players ready.'
            : 'Everyone must be ready to start.'}
      </p>
      <Loading />
      {issue && <div className="issue">{issue}</div>}
      <div className="actions flex gap-5 items-center flex-wrap">
        <button
          className="primary"
          disabled={!connected || progress !== 100}
          onClick={() => socket.emit('ready')}
        >
          {ready ? 'Unready' : 'Ready up'}
        </button>
        {l!.host === id && (
          <button className="primary" disabled={!canStart} onClick={() => socket.emit('start')}>
            Start match
          </button>
        )}
        <button className="ghost" onClick={() => leave()}>
          Leave room
        </button>
      </div>
    </Page>
  )
}
export function Guide() {
  const [tab, select] = useState('Rules'),
    [index, choose] = useState(0)
  const { bindings, touch } = useSettings()
  return (
    <Page
      title="How to play"
      photo={tab === 'Items' ? 'corridor-warden-silhouette' : 'hosteler-with-kettle'}
      wide
    >
      <div className="tabs flex gap-6">
        {['Rules', 'Items', 'Controls'].map((t) => (
          <button className={tab === t ? 'current' : ''} key={t} onClick={() => select(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Rules' ? (
        <>
          <p>
            Easy starts at 5:00, Normal at 3:00, Hard at 1:30 and Very Hard at 1:00. Search 204, 206, 207, 208
            and 210. The exit is at the end of the hall past 210.
          </p>
          {(Object.keys(objectives) as Role[]).map((r) => (
            <div key={r}>
              <h3>{r}</h3>
              <p>{objectives[r]}</p>
            </div>
          ))}
          <p>
            Reports last 12 seconds. Full noise or eight finds start inspection early. Face the Warden up
            close and {touch ? 'tap Use' : 'press ' + keyName(bindings.Interact)} to push him and take the
            key. If the key holder is caught or disconnects, another active Hosteler gets the key. Players
            leave one at a time. The round ends when all Hostelers have escaped or been caught.
          </p>
        </>
      ) : tab === 'Items' ? (
        <>
          <p>
            Check the desk, beds and floor. Aim at an item and{' '}
            {touch ? 'tap Use' : 'press ' + keyName(bindings.Interact)}. Carry one at a time. Repeat pickups
            add no time.
          </p>
          <Exhibit index={index} />
          {items.map((m, i) => (
            <button
              className={'line evidence ' + (index === i ? 'current' : '')}
              key={m.label}
              onFocus={() => choose(i)}
              onClick={() => choose(i)}
            >
              <span>
                <small>0{i + 1}</small>　{m.label}
              </span>
              <b>{Math.round(m.mass * 1000)} g</b>
            </button>
          ))}
          <p>
            Look down at a bed while crouching, aim inside an open almirah or use the bin for smaller items.
            {touch ? 'Tap Use' : 'Press ' + keyName(bindings.Interact)} to hide.
          </p>
        </>
      ) : (
        <div className="controls">
          {touch && (
            <p>
              Drag the stick to move and swipe the scene to look. Tap Sprint or Crouch to toggle it. The ring
              shows your remaining stamina. Aim and tap Use to interact, catch or report. Hold Inspect to
              examine a carried item. Tap the checklist for objectives.
            </p>
          )}
          {Object.entries(bindings).map(([k, v]) => (
            <div key={k} className="line">
              {k}
              <b>
                {k === 'Sprint' && v === 'ShiftLeft' && !Object.values(bindings).includes('ShiftRight')
                  ? 'Either Shift'
                  : keyName(v)}
              </b>
            </div>
          ))}
          <div className="line">
            Look <b>Mouse</b>
          </div>
          <div className="line">
            Use / Report <b>Left click</b>
          </div>
          <div className="line">
            Inspect <b>Hold right click</b>
          </div>
          <div className="line">
            Settings <b>Esc</b>
          </div>
        </div>
      )}
    </Page>
  )
}
export function Results() {
  const r = useSession((s) => s.results)!
  const caught = r.role === 'Hosteler' && r.result === 'Caught'
  const assisted = r.role === 'Saboteur' && r.won
  const winner = r.escaped === 0 ? 'Warden wins' : r.escaped === 1 ? 'Hosteler wins' : 'Hostelers win'
  const title = caught ? 'CAUGHT IN 4K' : assisted ? 'Saboteur wins' : winner
  const art = assisted
    ? '/art/saboteur-at-switch.png'
    : r.escaped
      ? '/videos/escape.jpg'
      : '/art/warden-at-door.png'
  const detail = assisted
    ? 'The Warden caught the Hosteler you reported.'
    : caught
      ? winner
      : r.won && r.role === 'Warden'
        ? 'No Hosteler escaped.'
        : r.won
          ? 'You made it out of Block C.'
          : r.role === 'Saboteur'
            ? 'No catch matched your reports.'
            : r.role === 'Hosteler'
              ? 'Time ran out.'
              : 'The exit was breached.'
  useEffect(() => {
    const timer = setTimeout(() => {
      if (useSession.getState().screen === 'results')
        set({ screen: 'outro', results: undefined, capture: undefined })
    }, RULES.results)
    return () => clearTimeout(timer)
  }, [])
  return (
    <section
      className={
        caught
          ? 'game-over caught'
          : 'game-over verdictCard ' + (assisted ? 'assist' : r.escaped ? 'safe' : 'secured')
      }
      style={caught ? undefined : { backgroundImage: 'url(' + art + ')' }}
    >
      <div>
        <p>
          {r.role}
          {!caught && (r.won ? ' · Victory' : ' · Defeat')}
        </p>
        <h1>{title}</h1>
        <div className="verdictDetail">{detail}</div>
        {assisted ? (
          <div className="alsoWon">{winner}</div>
        ) : (
          r.saboteurWon && <div className="alsoWon">Saboteur wins · Report confirmed</div>
        )}
        <div className="round-totals">
          <span>{r.found} / 8 found</span>
          <span>{r.escaped} escaped</span>
          <span>{r.catches} caught</span>
        </div>
      </div>
    </section>
  )
}
export function OptionsPage() {
  return (
    <Page title="Settings" photo="hostel-room-night" close={back}>
      <Settings close={back} />
    </Page>
  )
}
export function Exit() {
  return (
    <Page title="Leaving Block C" photo="corridor-warden-silhouette" close={back}>
      <p>Close this browser tab to exit. Player data clears after each match.</p>
      <button className="primary" onClick={() => navigate('menu')}>
        Return to menu
      </button>
      <button className="ghost ml-6" onClick={() => navigate('intro')}>
        Replay intro
      </button>
    </Page>
  )
}
