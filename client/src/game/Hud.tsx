import { useState, useEffect } from 'react'
import { objectives, distance, staggered, canSteal, clockLabel, RULES } from '../../../shared/game'
import { items, locationOf, exitPoint } from '../../../shared/scene'
import { latest, leave, serverTime, useSession } from '../stores/session'
import { keyName, useSettings } from '../stores/settings'
import { Settings } from '../screens/Settings'
import { controls, hud } from './controller'

import { Touch } from './Touch'
export function Hud() {
  const { id, role, connected, report } = useSession(),
    { paused, prompt, objective, captured, lockFailed, inspect } = hud(),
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
    found = s.items.filter((i) => i.foundAt !== undefined).length
  const bonus = s.items.reduce(
    (sum, i) => sum + (i.foundAt !== undefined && now - i.foundAt < 1800 ? RULES.findBonus / 1000 : 0),
    0,
  )
  const steal = canSteal(s)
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
  const destination = steal && warden ? warden : exitPoint
  const toExit = Math.atan2(p.x - destination.x, p.z - destination.z) - p.yaw
  const direction = ['↑', '↖', '←', '↙', '↓', '↘', '→', '↗'][
    ((Math.round(toExit / (Math.PI / 4)) % 8) + 8) % 8
  ]
  const objectiveText = p.escaped
    ? 'Escaped'
    : p.caught
      ? 'Caught in 4K'
      : staggered(p, now)
        ? 'Stunned · ' + Math.ceil((p.actionAt + RULES.stagger - now) / 1000) + 's'
        : steal
          ? role === 'Hosteler'
            ? warden
              ? 'Push the Warden'
              : 'Warden offline'
            : 'Guard the key'
          : s.unlocked
            ? 'Exit open'
            : key?.id === p.id
              ? 'You have the key'
              : key
                ? 'Key · ' + key.name
                : s.entry
                  ? 'Inspection active'
                  : 'Inspection in ' + Math.max(0, Math.ceil((s.inspectionAt - now) / 1000)) + 's'

  return (
    <>
      <div
        className="hud absolute inset-0 pointer-events-none"
        hidden={overlay || paused}
        style={{ boxShadow: 'inset 0 0 12vw rgba(162,12,14,' + intensity * 0.45 + ')' }}
      >
        <div className="role">
          {role}
          <div>{found} / 8 found</div>
          <div className="stash" aria-hidden="true">
            {s.items.map((item, i) => (
              <i key={item.id} className={i < found ? 'filled' : ''} />
            ))}
          </div>
        </div>
        <div className={'timer ' + (s.phase === 'playing' && remaining <= 10 ? 'red' : '')}>
          {t(Math.floor(remaining / 60))}:{t(remaining % 60)}
          {bonus > 0 && (
            <span className="clockBonus" key={found}>
              +{bonus}s
            </span>
          )}
          {!touch && p.stamina < 100 && !p.caught && !p.escaped && (
            <div className="stamina" aria-label="Stamina" role="meter" aria-valuenow={Math.round(p.stamina)}>
              <i style={{ transform: 'scaleX(' + p.stamina / 100 + ')' }} />
            </div>
          )}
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
          {(key || s.unlocked || (steal && warden && role === 'Hosteler')) && !p.escaped && !p.caught && (
            <div>
              {steal ? 'Warden' : 'Exit past 210'}　{direction} {Math.round(distance(p, destination))} m
            </div>
          )}
        </div>
        {report && report.until > now && (
          <div className="radio">
            {report.name}　/　{report.location}　{Math.ceil((report.until - now) / 1000)}s
          </div>
        )}
        <div className="dot" />
        <div className="prompt" hidden={touch && inspect}>
          {p.escaped ? (
            'Escaped · Waiting for the others'
          ) : p.caught ? (
            'Caught in 4K · Waiting for the others'
          ) : p.blockingDoor !== undefined ? (
            <span className="hideGuide">Step clear to let the door swing</span>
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
          ) : steal && role === 'Hosteler' && warden ? (
            <span className="hideGuide">
              Face the Warden up close · {touch ? 'Tap Use' : keyName(bindings.Interact)} to push
            </span>
          ) : s.practice && held && !key && !s.unlocked ? (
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
        {touch && held && <div className="touchItem">{items[held.id].label}</div>}
        {!touch && (
          <div className="held">
            {held && (
              <>
                <strong>{items[held.id].label}</strong>
                <kbd>{keyName(bindings.Drop)}</kbd>{' '}
                {items[held.id].sound === 'glass' ? 'Drop & break' : 'Drop'}　 <kbd>RMB</kbd> Inspect
              </>
            )}
            {!held && !p.caught && !p.escaped && (
              <>
                <kbd>{keyName(bindings.Flashlight)}</kbd> Flashlight　<kbd>{keyName(bindings.Objective)}</kbd>{' '}
                Objective
              </>
            )}
          </div>
        )}
        {!captured && connected && !overlay && !touch && !paused && (
          <div className="lockHint">
            {lockFailed ? 'Drag to look · Click to retry mouse capture' : 'Click to look around'}
          </div>
        )}
        {!connected && <div className="lockHint">Reconnecting…</div>}
      </div>
      {touch && !paused && !overlay && (
        <Touch
          stamina={p.stamina}
          flash={p.flash}
          held={!!held}
          ready={!!prompt && prompt.op !== 'hint'}
          inactive={p.caught || p.escaped}
        />
      )}
      {overlay && !paused && (
        <div
          className={'page reveal ' + (touch && objective ? 'touchObjectives' : 'pointer-events-none')}
          style={{ backgroundImage: 'url(/art/' + photo + '.png)' }}
        >
          <section>
            {touch && objective && (
              <button className="closeObjectives" onClick={() => hud.setState({ objective: false })}>
                Close
              </button>
            )}
            <div className="eyebrow">{objective ? 'Objectives' : 'Your role'}</div>
            <h1>{role}</h1>
            <p>{objectives[role]}</p>
            {s.phase === 'reveal' ? (
              <div className="caption">Match starts in {remaining}s</div>
            ) : (
              <div className="checklist">
                {s.items.map((i) => (
                  <div key={i.id} className={i.foundAt !== undefined ? 'done' : ''}>
                    {i.brokenAt !== undefined ? 'Broken glass' : items[i.id].label}{' '}
                    {i.foundAt === undefined && <small>{locationOf(i)}</small>}
                  </div>
                ))}
              </div>
            )}
            {touch && !objective && (
              <p className="touchGuide">Drag to move · Swipe to look · Tap Sprint or Crouch</p>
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
                  <kbd>{keyName(bindings.Sprint)}</kbd> Sprint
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
              {s.practice ? 'Practice paused' : 'Match in progress'}　/　{clockLabel(s.ends - now)}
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
