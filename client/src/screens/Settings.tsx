import { installed, toggleFullscreen } from '../fullscreen'
import { useState } from 'react'
import { bindings, change, keyName, presets, useSettings, type Bind, type Options } from '../stores/settings'
type Num = { [K in keyof Options]: Options[K] extends number ? K : never }[keyof Options]
export function Settings({ close, leave }: { close: () => void; leave?: () => void }) {
  const s = useSettings(),
    [tab, setTab] = useState('Display'),
    [capture, setCapture] = useState<Bind>(),
    [message, setMessage] = useState('')
  const slider = (name: string, k: Num, min = 0, max = 100, step = 1, suffix = '%') => (
    <label key={k}>
      {name}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={s[k]}
        onChange={(e) => change({ [k]: Number(e.target.value) })}
      />
      <output>
        {s[k]}
        {suffix}
      </output>
    </label>
  )
  const toggle = (name: string, k: keyof Options) => (
    <button key={k} className="line" onClick={() => change({ [k]: !s[k] })}>
      {name}
      <b>{s[k] ? 'On' : 'Off'}</b>
    </button>
  )
  return (
    <div className="settings">
      <div className="tabs flex gap-6">
        {['Display', 'Sound', 'Controls'].map((t) => (
          <button
            key={t}
            className={t === tab ? 'current' : ''}
            onClick={() => {
              setTab(t)
              setCapture(undefined)
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="settingsList">
        {tab === 'Display' ? (
          <>
            <div className="preset flex gap-1">
              {['Low', 'Medium', 'High', 'Ultra'].map((t, i) => (
                <button
                  key={t}
                  className={s.preset === i ? 'selected' : ''}
                  onClick={() => change({ preset: i, ...presets[i] })}
                >
                  {t}
                </button>
              ))}
            </div>
            {!installed() && (
              <button
                className="line"
                data-fullscreen-toggle
                onClick={async () => {
                  try {
                    await toggleFullscreen()
                    setMessage('')
                  } catch {
                    setMessage(
                      /iPhone|iPad|iPod/.test(navigator.userAgent)
                        ? 'In Safari, tap Share → Add to Home Screen and open as a web app.'
                        : 'Fullscreen unavailable here. Try opening the game in your browser.',
                    )
                  }
                }}
              >
                Toggle fullscreen <b>↗</b>
              </button>
            )}
            {message && <p role="status">{message}</p>}
            {slider('Resolution', 'resolution', 50, 150, 5)}
            <button
              className="line"
              onClick={() =>
                change({
                  shadows: ({ 0: 512, 512: 1024, 1024: 2048, 2048: 0 } as Record<number, number>)[s.shadows],
                })
              }
            >
              Shadows <b>{s.shadows || 'Torch only'}</b>
            </button>
            <button className="line" onClick={() => change({ textures: (s.textures + 1) % 3 })}>
              Texture quality {leave ? '· next round' : ''}
              <b>{['High', 'Medium', 'Low'][s.textures]}</b>
            </button>
            {toggle('Ambient occlusion', 'ao')}
            {toggle('Bloom', 'bloom')}
            {toggle('Light beams', 'beams')}
            {toggle('Anti-aliasing', 'aa')}
            {toggle('Film grain', 'grain')}
          </>
        ) : tab === 'Sound' ? (
          <>
            {slider('Master', 'volume')}
            {slider('Score', 'music')}
            {slider('Ambience', 'ambient')}
            {slider('Effects', 'effects')}
          </>
        ) : (
          <>
            {slider('Field of view', 'fov', 75, 105, 1, '°')}
            {slider('Sensitivity', 'sensitivity', 0.2, 3, 0.1, '×')}
            {toggle('Camera motion', 'motion')}
            {toggle('Touch controls', 'touch')}
            {(Object.keys(s.bindings) as Bind[]).map((k) => (
              <button
                className="line"
                key={k}
                onClick={() => setCapture(k)}
                onBlur={() => setCapture(undefined)}
                onKeyDown={(e) => {
                  if (capture !== k) return
                  e.stopPropagation()
                  e.preventDefault()
                  if (e.code !== 'Escape') {
                    const map = { ...s.bindings },
                      other = (Object.keys(map) as Bind[]).find((a) => map[a] === e.code)
                    if (other) map[other] = map[k]
                    map[k] = e.code
                    change({ bindings: map })
                  }
                  setCapture(undefined)
                }}
              >
                {k}
                <b>{k === capture ? 'Press a key' : keyName(s.bindings[k])}</b>
              </button>
            ))}
            <button className="line" onClick={() => change({ bindings })}>
              Restore default keys
            </button>
          </>
        )}
      </div>
      <div className="flex items-center gap-6 mt-5">
        <button className="primary" onClick={close}>
          {leave ? 'Resume' : 'Done'}
        </button>
        {leave && (
          <button className="ghost" onClick={leave}>
            Leave match
          </button>
        )}
      </div>
    </div>
  )
}
