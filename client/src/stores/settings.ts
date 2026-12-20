import { create } from 'zustand'
export const bindings = {
  Forward: 'KeyW',
  Back: 'KeyS',
  Left: 'KeyA',
  Right: 'KeyD',
  Interact: 'KeyE',
  Flashlight: 'KeyF',
  Drop: 'KeyQ',
  Crouch: 'KeyC',
  Sprint: 'ShiftLeft',
  Objective: 'Tab',
  Camera: 'KeyV',
  Shoulder: 'KeyB',
}
export type Bind = keyof typeof bindings
export const mobile = matchMedia('(pointer: coarse)').matches
export const presets = [
  {
    resolution: mobile ? 100 : 60,
    shadows: 0,
    textures: 2,
    ao: false,
    bloom: false,
    beams: false,
    aa: false,
    grain: false,
  },
  { resolution: 85, shadows: 512, textures: 1, ao: false, bloom: true, beams: true, aa: true, grain: true },
  { resolution: 100, shadows: 1024, textures: 0, ao: false, bloom: true, beams: true, aa: true, grain: true },
  { resolution: 130, shadows: 2048, textures: 0, ao: true, bloom: true, beams: true, aa: true, grain: true },
]
const index = mobile ? 0 : 2
const defaults = {
  preset: index,
  ...presets[index],
  fov: 90,
  sensitivity: 1,
  motion: true,
  volume: 76,
  music: 65,
  effects: 85,
  ambient: 70,
  touch: mobile,
  bindings,
}
export type Options = typeof defaults
const storageKey = 'room207.settings'
function preferences(): Options {
  const options = { ...defaults, bindings: { ...bindings } }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}')
    const ranges = {
      preset: [0, 3],
      resolution: [50, 150],
      textures: [0, 2],
      fov: [75, 105],
      sensitivity: [0.2, 3],
      volume: [0, 100],
      music: [0, 100],
      effects: [0, 100],
      ambient: [0, 100],
    }
    for (const k of Object.keys(ranges) as (keyof typeof ranges)[]) {
      const [lo, hi] = ranges[k]
      if (
        Number.isFinite(saved[k]) &&
        saved[k] >= lo &&
        saved[k] <= hi &&
        (k === 'sensitivity' || Number.isInteger(saved[k]))
      )
        options[k] = saved[k]
    }
    if ([0, 512, 1024, 2048].includes(saved.shadows)) options.shadows = saved.shadows
    for (const k of ['motion', 'touch', 'ao', 'aa', 'bloom', 'beams', 'grain'] as const)
      if (typeof saved[k] === 'boolean') options[k] = saved[k]
    const keys = Object.keys(bindings) as Bind[]
    const codes = keys.map((k) => saved.bindings?.[k])
    if (
      new Set(codes).size === keys.length &&
      codes.every((code) => typeof code === 'string' && /^[a-zA-Z0-9]{1,32}$/.test(code) && code !== 'Escape')
    )
      for (const k of keys) options.bindings[k] = saved.bindings[k]
    // Change the old default pair once, without stealing C from a custom action.
    if (
      !saved.controlsVersion &&
      options.bindings.Crouch === 'ShiftLeft' &&
      options.bindings.Sprint === 'ControlLeft' &&
      !codes.includes('KeyC')
    ) {
      options.bindings.Crouch = bindings.Crouch
      options.bindings.Sprint = bindings.Sprint
    }
    if (!saved.controlsVersion && mobile && options.preset === 0 && options.resolution === 60)
      options.resolution = presets[0].resolution
  } catch {
    /* Storage can be blocked or contain obsolete preferences. */
  }
  return options
}
export const useSettings = create<Options>(preferences)
export function change(patch: Partial<Options>) {
  useSettings.setState(patch)
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ...useSettings.getState(), controlsVersion: 2 }))
  } catch {
    /* Keep the in-memory settings when storage is unavailable. */
  }
}
export const keyName = (s: string) =>
  s
    .replace(/^Key|^Digit/, '')
    .replace('Control', 'Ctrl')
    .replace(/(Shift|Ctrl|Alt)(Left|Right)/, '$1')
