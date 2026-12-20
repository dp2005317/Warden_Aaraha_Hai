import { memo, useEffect, useRef, type MouseEvent, type PointerEvent } from 'react'
import { act, useSession } from '../stores/session'
import { controls, hud } from './controller'
import './touch.css'

const lines = {
  use: 'M7.5 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6.5a1.5 1.5 0 0 1 3 0V12 8a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-7 7h-1c-3 0-4-2-5-3l-4-6q-1-3 2-2l3 3',
  light: 'M6 3h12v4l-3 4v10H9V11L6 7ZM6 7h12M9 11h6M12 14v2',
  sprint: 'M18 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM5 11l4-4 4 1-3 6 5 2 1 6M13 8l3 4 5-1M9 16l-3 4H2',
  crouch: 'M16 5a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0ZM19 14l-5-1-3-4-6 6 8 1-2 5h5M5 15l-2 6h5',
  menu: 'M8 5v14M16 5v14',
  objective: 'M3 6l1.6 1.6L8 4m3 2h10M3 12l1.6 1.6L8 10m3 2h10M3 18l1.6 1.6L8 16m3 2h10',
  camera: 'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  swap: 'M3 8h18l-4-4M21 16H3l4 4',
  drop: 'M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5',
  inspect: 'M17 10A7 7 0 1 1 3 10a7 7 0 0 1 14 0Zm-2 5 6 6M7 10h6M10 7v6',
}
function Icon({ name }: { name: keyof typeof lines }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'menu' ? 3 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={lines[name]} />
    </svg>
  )
}
// Secondary fingers may never generate a click while the first is moving the stick.
// Handle those actions on contact, retaining keyboard and assistive activation.
function press(action: () => void) {
  return {
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      if (e.button === 0) action()
    },
    onClick(e: MouseEvent<HTMLButtonElement>) {
      if (e.detail === 0) action()
    },
  }
}
type Props = {
  stamina: number
  flash: boolean
  held: boolean
  ready: boolean
  inactive: boolean
}
export const Touch = memo(function Touch({ stamina, flash, held, ready, inactive }: Props) {
  const maySwitch = useSession((s) => s.thirdPerson)
  const { third, inspect, touchMode } = hud()
  const stick = useRef({ id: -1, x: 0, y: 0, radius: 1 })
  const drag = useRef({ id: -1, x: 0, y: 0 })
  const knob = useRef<HTMLDivElement>(null)
  const release = () => {
    stick.current.id = drag.current.id = -1
    if (knob.current) knob.current.style.transform = ''
    controls.releaseTouch()
  }
  useEffect(() => {
    window.addEventListener('blur', release)
    window.addEventListener('resize', release)
    return () => {
      window.removeEventListener('blur', release)
      window.removeEventListener('resize', release)
      release()
    }
  }, [])
  function move(e: PointerEvent) {
    const s = stick.current
    if (s.id !== e.pointerId) return
    const x = e.clientX - s.x,
      y = e.clientY - s.y
    const scale = s.radius / Math.max(s.radius, Math.hypot(x, y))
    if (knob.current) knob.current.style.transform = 'translate3d(' + x * scale + 'px,' + y * scale + 'px,0)'
    controls.stick(x / s.radius, -y / s.radius)
  }
  return (
    <div className="touch" onContextMenu={(e) => e.preventDefault()}>
      <div
        className="swipe"
        onPointerDown={(e) => {
          if (drag.current.id !== -1) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (e.pointerId !== d.id) return
          const scale = 960 / Math.min(innerWidth, innerHeight)
          controls.aim((e.clientX - d.x) * scale, (e.clientY - d.y) * scale)
          d.x = e.clientX
          d.y = e.clientY
        }}
        onLostPointerCapture={(e) => {
          if (e.pointerId === drag.current.id) drag.current.id = -1
        }}
      />
      <div className="touchView">
        {maySwitch && (
          <button aria-label={third ? 'First person' : 'Third person'} onClick={() => controls.view()}>
            <Icon name="camera" />
            {third ? 'FPP' : 'TPP'}
          </button>
        )}
        {maySwitch && third && (
          <button aria-label="Swap shoulders" onClick={() => controls.view(true)}>
            <Icon name="swap" />
          </button>
        )}
      </div>
      <div className="touchTools">
        <button aria-label="Objectives" onClick={() => hud.setState({ objective: true })}>
          <Icon name="objective" />
        </button>
        <button aria-label="Menu" onClick={controls.pause}>
          <Icon name="menu" />
        </button>
      </div>
      {!inactive && (
        <>
          <div
            className="stick"
            aria-label="Move"
            role="group"
            onPointerDown={(e) => {
              if (stick.current.id !== -1) return
              e.currentTarget.setPointerCapture(e.pointerId)
              const bounds = e.currentTarget.getBoundingClientRect()
              stick.current = {
                id: e.pointerId,
                x: bounds.x + bounds.width / 2,
                y: bounds.y + bounds.height / 2,
                radius: bounds.width * 0.34,
              }
              move(e)
            }}
            onPointerMove={move}
            onLostPointerCapture={(e) => {
              if (e.pointerId !== stick.current.id) return
              stick.current.id = -1
              controls.stick(0, 0)
              if (knob.current) knob.current.style.transform = ''
            }}
          >
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <path
                d="M45 12l5-5 5 5M45 88l5 5 5-5M12 45l-5 5 5 5M88 45l5 5-5 5"
                stroke="white"
                strokeWidth="2"
                fill="none"
              />
            </svg>
            <div ref={knob} />
          </div>
          <div className="touchActions">
            <button className={'touchUse' + (ready ? ' ready' : '')} {...press(controls.use)}>
              <Icon name="use" />
              Use
            </button>
            <button className="touchLight" aria-pressed={flash} {...press(() => act('flash'))}>
              <Icon name="light" />
              Light
            </button>
            <button
              className="touchCrouch"
              aria-pressed={touchMode === 'crouch'}
              {...press(() => controls.gait('crouch'))}
            >
              <Icon name="crouch" />
              Crouch
            </button>
            <button
              className="touchSprint"
              aria-pressed={touchMode === 'sprint'}
              {...press(() => controls.gait('sprint'))}
            >
              <svg className="endurance" aria-hidden="true" viewBox="0 0 50 50">
                <circle
                  cx="25"
                  cy="25"
                  r="23.5"
                  fill="none"
                  strokeWidth="2"
                  pathLength="100"
                  strokeDasharray={stamina + ' 100'}
                  stroke={stamina < 22 ? '#ff674d' : 'currentColor'}
                />
              </svg>
              <Icon name="sprint" />
              Sprint
            </button>
            {held && (
              <>
                <button
                  className="touchInspect"
                  aria-pressed={inspect}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    hud.setState({ inspect: true })
                  }}
                  onLostPointerCapture={() => hud.setState({ inspect: false })}
                >
                  <Icon name="inspect" />
                  Inspect
                </button>
                <button
                  className="touchDrop"
                  {...press(() => {
                    hud.setState({ inspect: false })
                    act('drop')
                  })}
                >
                  <Icon name="drop" />
                  Drop
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
})
