import { create } from 'zustand'
import { io } from 'socket.io-client'
import { RULES, type Lobby, type State, type Role, type Summary, type Report } from '../../../shared/game'
import { audioFrame, sound } from '../game/audio'
export type Screen =
  | 'intro'
  | 'menu'
  | 'create'
  | 'join'
  | 'practice'
  | 'guide'
  | 'settings'
  | 'exit'
  | 'lobby'
  | 'game'
  | 'results'
  | 'outro'
type Session = {
  thirdPerson?: boolean
  screen: Screen
  lobby?: Lobby
  role?: Role
  id: string
  connected: boolean
  waiting: boolean
  issue: string
  capture?: 'playing' | 'escaping' | 'seen'
  results?: Summary
  report?: Report
}
export let invite = new URLSearchParams(location.search).get('room')?.toUpperCase() || ''
if (invite) history.replaceState(null, '', location.pathname)
export const useSession = create<Session>(() => ({
  screen: 'intro',
  id: '',
  issue: '',
  connected: false,
  waiting: false,
}))
export const set = useSession.setState
export function navigate(screen: Screen) {
  set({ screen, issue: '', waiting: false })
}
export const socket = io(import.meta.env.VITE_SERVER_URL || undefined, {
  autoConnect: false,
  transports: ['websocket', 'polling'],
  tryAllTransports: true,
})
let credential: { code: string; id: string; secret: string } | undefined
let delta = 0,
  serial = 0
export const serverTime = (): number => (latest()?.paused ? latest().time : Date.now() + delta)
export const frames: State[] = []
export const latest = () => frames[frames.length - 1]
let expiry: ReturnType<typeof setTimeout> | undefined
function armExpiry(ends: number) {
  clearTimeout(expiry)
  expiry = setTimeout(() => leave('', false), Math.max(0, ends - serverTime() + 450))
}
function receive(s: State) {
  if (!credential) return
  const diff = s.time - Date.now()
  const changed = !!latest()?.paused !== !!s.paused
  delta = frames.length && !changed ? Math.max(diff, delta - 0.7) : diff
  if (changed) {
    frames.length = 0
    clearTimeout(expiry)
  }
  // A pickup can move the deadline even when the local player did not act.
  if (!s.paused && (changed || latest()?.ends !== s.ends || latest()?.phase !== s.phase))
    armExpiry(s.ends + (s.phase === 'reveal' ? s.duration : 0))
  frames.push(s)
  // A last escape or catch can arrive in the private result alone.
  const me = s.players.find((p) => p.id === credential?.id)
  if (!useSession.getState().capture && (me?.caught || me?.escaped))
    set({ capture: me.caught ? 'playing' : 'escaping' })
  if (frames.length > 12) frames.shift()
}
export function act(command: string, expected?: string) {
  if (socket.connected) socket.emit('act', { seq: ++serial, command, expected })
}
function clearPrivate() {
  clearTimeout(expiry)
  frames.length = 0
  credential = undefined
  serial = 0
  invite = ''
  audioFrame()
  if (document.pointerLockElement) document.exitPointerLock()
  history.replaceState(null, '', location.pathname)
  socket.sendBuffer.length = 0
  socket.receiveBuffer.length = 0
  socket.disconnect()
  delta = 0
}
const empty = {
  connected: false,
  waiting: false,
  thirdPerson: false,
  lobby: undefined,
  id: '',
  role: undefined,
  report: undefined,
  results: undefined,
  capture: undefined,
}
export function leave(issue = '', notify = true) {
  if (notify && socket.connected) socket.emit('leave')
  clearPrivate()
  set({ ...empty, screen: 'menu', issue })
}
window.addEventListener('pagehide', () => {
  if (credential || useSession.getState().results) leave()
})
socket.on('connect', () => {
  set({ connected: true })
  if (credential) socket.emit('enter', credential)
})
socket.on('disconnect', () => {
  set({ connected: false })
  if (credential) {
    const s = latest()
    const end = s && !s.paused ? s.ends + (s.phase === 'reveal' ? s.duration : 0) : Infinity
    armExpiry(Math.min(end, serverTime() + RULES.reconnect))
  }
})
socket.on('connect_error', () => {
  if (!credential) set({ issue: 'Cannot reach the game server.', waiting: false })
})
socket.on('member', (m) => {
  clearTimeout(expiry)
  credential = m
  invite = ''
  set({ id: m.id, issue: '', waiting: false })
})
socket.on('lobby', (lobby) => set({ lobby, screen: 'lobby', issue: '' }))
socket.on('role', ({ role, state, thirdPerson }) => {
  frames.length = 0
  receive(state)
  set({ role, thirdPerson, screen: 'game', issue: '', lobby: undefined })
})
socket.on('snapshot', receive)
socket.on('sound', sound)
socket.on('report', (report) => {
  if (credential) set({ report })
})
socket.on('results', (results: Summary) => {
  const capture =
    useSession.getState().capture ??
    (results.role !== 'Hosteler'
      ? undefined
      : results.won
        ? 'escaping'
        : results.result === 'Caught'
          ? 'playing'
          : undefined)
  clearPrivate()
  set({ ...empty, screen: 'results', issue: '', results, capture })
})
socket.on('closed', (reason) => leave(reason, false))
socket.on('issue', (issue) => {
  if (credential && useSession.getState().screen !== 'lobby') leave(issue, false)
  else set({ waiting: false, issue })
})
