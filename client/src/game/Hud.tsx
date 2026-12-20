import { useState, useEffect, useRef, type PointerEvent } from 'react'
import { objectives, distance } from '../../../shared/game'
import { items, locationOf, exitPoint } from '../../../shared/scene'
import { act, latest, leave, serverTime, useSession } from '../stores/session'
import { keyName, useSettings } from '../stores/settings'
import { Settings } from '../screens/Settings'
import { controls, hud } from './controller'

function Touch() {
  const maySwitch = useSession((s) => s.thirdPerson)
  const third = hud((s) => s.third)
  const stick = useRef([0, 0]),
    drag = useRef([0, 0]),
    bind = useSettings((s) => s.bindings)
  const start = (e: PointerEvent, at: number[]) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    at[0] = e.clientX
    at[1] = e.clientY
  }
  return (
    <div className="touch">
      <div
        className="swipe"
        onPointerDown={(e) => start(e, drag.current)}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          controls.aim((e.clientX - drag.current[0]) * 2.4, (e.clientY - drag.current[1]) * 2.4)
          start(e, drag.current)
        }}
      />
      <div
        className="stick"
        onPointerDown={(e) => start(e, stick.current)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            controls.stick((e.clientX - stick.current[0]) / 38, (stick.current[1] - e.clientY) / 38)
        }}
        onLostPointerCapture={() => controls.stick(0, 0)}
      >
        Move
      </div>
      <div className="touchKeys">
        <button onClick={() => controls.use()}>Use</button>
        <button onClick={() => act('flash')}>Light</button>
        <button onClick={() => act('drop')}>Drop</button>
        <button onClick={() => controls.toggle(bind.Crouch)}>Crouch</button>
        <button onClick={() => controls.toggle(bind.Sprint)}>Run</button>
        <button onClick={controls.pause}>Menu</button>
        {maySwitch && <button onClick={() => controls.view()}>{third ? 'FPP' : 'TPP'}</button>}
        {maySwitch && (
          <button disabled={!third} onClick={() => controls.view(true)}>
            Swap
          </button>
        )}
        <button
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            hud.setState({ inspect: true })
          }}
          onLostPointerCapture={() => hud.setState({ inspect: false })}
        >
          Inspect
        </button>
      </div>
    </div>
  )
}
export function Hud() {
  const { id, role, connected, report } = useSession(),
    { paused, prompt, objective, captured, lockFailed } = hud(),
    { touch, bindings } = useSettings()
  const [now, show] = useState(serverTime())
  useEffect(() => {
    const timer = setInterval(() => show(serverTime()), 75)
    return () => clearInterval(timer)
  }, [])
  const s = latest(),
    p = s?.players.find((p) => p.id === id)
  if (!s || !p || !role) return null
  const remaining = Math.max(0, Math.ceil((s.ends - now) / 1000))
  const held = s.items.find((i) => i.owner === id),
    hidden = s.items.filter((i) => i.state === 'HIDDEN').length
  const t = (v: number) => String(v).padStart(2, '0')
  const warden = s.players.find((p) => p.warden && p.online)
  const intensity = warden && !p.warden ? Math.max(0, 1 - distance(p, warden) / 4.2) : 0
  const overlay = s.phase === 'reveal' || objective
  const photo = {
    Hosteler: 'hosteler-with-kettle',
    Warden: 'warden-at-door',
    Saboteur: 'saboteur-at-switch',
  }[role]
  const key = s.players.find((q) => q.id === s.keyOwner)
  const toExit = Math.atan2(p.x - exitPoint.x, p.z - exitPoint.z) - p.yaw
  const direction = ['↑', '↖', '←', '↙', '↓', '↘', '→', '↗'][
    ((Math.round(toExit / (Math.PI / 4)) % 8) + 8) % 8
  ]
  const objectiveText = p.escaped
    ? 'Escaped'
    : p.caught
      ? 'Caught in 4K'
      : s.unlocked
        ? 'Exit open'
        : key?.id === p.id
          ? 'You have the key'
          : key
            ? 'Key · ' + key.name
            : s.entry
              ? 'Inspection active'
              : 'Inspection in ' + Math.max(0, remaining - 45) + 's'

  return (
    <>
      <div
        className="hud absolute inset-0 pointer-events-none"
        hidden={overlay || paused}
        style={{ boxShadow: 'inset 0 0 12vw rgba(162,12,14,' + intensity * 0.45 + ')' }}
      >
        <div className="role">
          {role}
          <div>{hidden} / 8 hidden</div>
          <div className="stash" aria-hidden="true">
            {s.items.map((item, i) => (
              <i key={item.id} className={i < hidden ? 'filled' : ''} />
            ))}
          </div>
        </div>
        <div className={'timer ' + (s.phase === 'playing' && remaining <= 10 ? 'red' : '')}>
          {t(Math.floor(remaining / 60))}:{t(remaining % 60)}
        </div>
        <div className="entry">
          {objectiveText}
          <div className="location">
            <svg
              width="14"
              height="16"
              viewBox="0 0 16 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <path d="M8 17S2 11 2 7a6 6 0 1112 0c0 4-6 10-6 10Z" />
              <circle cx="8" cy="7" r="2" />
            </svg>
            {locationOf(p)}
          </div>
          {(key || s.unlocked) && !p.escaped && !p.caught && (
            <div>
              Exit past 210　{direction} {Math.round(distance(p, exitPoint))} m
            </div>
          )}
        </div>
        {report && report.until > now && (
          <div className="radio">
            {report.name}　/　{report.location}　{Math.ceil((report.until - now) / 1000)}s
          </div>
        )}
        <div className="dot" />
        <div className="prompt">
          {p.escaped ? (
            'Escaped · Waiting for the others'
          ) : p.caught ? (
            'Caught in 4K · Waiting for the others'
          ) : prompt ? (
            <span
              className={
                s.practice && held
                  ? prompt.op === 'hide'
                    ? 'hideReady'
                    : prompt.op === 'hint' || (prompt.op === 'door' && prompt.id >= 1 && prompt.id <= 4)
                      ? 'hideGuide'
                      : ''
                  : ''
              }
            >
              {prompt.op !== 'hint' && !touch && <kbd>{keyName(bindings.Interact)}</kbd>} {prompt.label}
            </span>
          ) : s.practice && held ? (
            <span className="hideGuide practiceTip">
              {p.crouch ? 'Aim under a bed' : 'Crouch beside a bed'} · Open an almirah
              {[0, 2].includes(held.id) ? '' : ' · Aim into a bin'}
            </span>
          ) : null}
        </div>
        <div className="meter">
          <div className="wave">
            {Array.from({ length: 33 }, (_, i) => (
              <i
                key={i}
                style={{
                  height:
                    2 +
                    Math.sin((i / 32) * Math.PI) *
                      (3 + s.noise * 0.31) *
                      Math.abs(Math.sin(i * 2.45 + now * 0.008)) +
                    'px',
                  background: s.noise > 75 ? '#f24e37' : '',
                }}
              />
            ))}
          </div>
          <div>
            Noise <b>{Math.round(s.noise)}%</b>
          </div>
        </div>
        <div className="held">
          {held && (
            <>
              <strong>{items[held.id].label}</strong>
              <kbd>{keyName(bindings.Drop)}</kbd> {items[held.id].sound === 'glass' ? 'Drop & break' : 'Drop'}
              　 <kbd>RMB</kbd> Inspect
            </>
          )}
          {!held && !p.caught && !p.escaped && (
            <>
              <kbd>{keyName(bindings.Flashlight)}</kbd> Flashlight　<kbd>{keyName(bindings.Objective)}</kbd>{' '}
              Objective
            </>
          )}
        </div>
        {!captured && connected && !overlay && !touch && !paused && (
          <div className="lockHint">
            {lockFailed ? 'Drag to look · Click to retry mouse capture' : 'Click to look around'}
          </div>
        )}
        {!connected && <div className="lockHint">Reconnecting…</div>}
      </div>
      {touch && !paused && <Touch />}
      {overlay && !paused && (
        <div
          className="page reveal pointer-events-none"
          style={{ backgroundImage: 'url(/art/' + photo + '.png)' }}
        >
          <section>
            <div className="eyebrow">{objective ? 'Objectives' : 'Your role'}</div>
            <h1>{role}</h1>
            <p>{objectives[role]}</p>
            {s.phase === 'reveal' ? (
              <div className="caption">Match starts in {remaining}s</div>
            ) : (
              <div className="checklist">
                {s.items.map((i) => (
                  <div key={i.id} className={i.state === 'HIDDEN' ? 'done' : ''}>
                    {i.brokenAt !== undefined ? 'Broken glass' : items[i.id].label}{' '}
                    {i.state === 'EXPOSED' && <small>{locationOf(i)}</small>}
                  </div>
                ))}
              </div>
            )}
            {!touch && (
              <div className="reveal-keys">
                <span>
                  <kbd>
                    {[bindings.Forward, bindings.Left, bindings.Back, bindings.Right].map(keyName).join('')}
                  </kbd>{' '}
                  Move
                </span>
                <span>
                  <kbd>{keyName(bindings.Interact)}</kbd> Interact
                </span>
                <span>
                  <kbd>{keyName(bindings.Crouch)}</kbd> Crouch
                </span>
                <span>
                  <kbd>Esc</kbd> Settings
                </span>
              </div>
            )}
          </section>
        </div>
      )}
      {paused && (
        <div className="page pause">
          <section>
            <div className="eyebrow">
              {s.practice ? 'Practice paused' : 'Match in progress'}　/　{remaining}s
            </div>
            <h1>Settings</h1>
            {lockFailed && (
              <p>
                Mouse capture unavailable. Try Resume again or{' '}
                <button className="ghost" onClick={() => controls.resume(true)}>
                  Drag to look
                </button>
              </p>
            )}
            <Settings close={() => controls.resume()} leave={() => leave()} />
          </section>
        </div>
      )}
    </>
  )
}
