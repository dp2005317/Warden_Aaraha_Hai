// Run against your own service. Creates one temporary lobby and removes it.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { io } from 'socket.io-client'

const url = new URL(process.env.TEST_SERVER || 'http://localhost:5173').origin
const origin = new URL(process.env.EXPECT_ORIGIN || url).origin
const request = (path, options) => fetch(url + path, { signal: AbortSignal.timeout(90000), ...options })
assert.deepEqual(await (await request('/health')).json(), { ok: true })
for (const path of ['/videos/intro.mp4', '/models/environment/complete_hostel.glb', '/audio/boots.wav']) {
  const response = await request(path, { headers: { Range: 'bytes=0-15' } })
  assert.equal(response.status, 206, path + ' should support a partial download')
  assert.equal((await response.arrayBuffer()).byteLength, 16)
}
const clients = []
const event = async (socket, name) => (await once(socket, name, { signal: AbortSignal.timeout(15000) }))[0]

async function enter(transport, fields) {
  const client = io(url, {
    transports: [transport],
    extraHeaders: { Origin: origin },
    forceNew: true,
    reconnection: false,
    autoConnect: false,
  })
  clients.push(client)
  const connected = event(client, 'connect')
  client.connect()
  await connected
  const lobby = event(client, 'lobby')
  client.emit('enter', fields)
  return lobby
}
try {
  const host = await enter('websocket', { mode: 'create', name: 'Hosting check' })
  assert.equal(host.link, origin + '/?room=' + host.code)
  const guest = await enter('polling', { mode: 'join', name: 'Guest', code: host.code })
  assert.equal(guest.players.length, 2)
  assert.equal(guest.link, host.link)
  console.log('Health, asset ranges, invite origin, WebSocket and polling join passed.')
} finally {
  for (const client of clients) {
    if (client.connected) client.emit('leave')
    client.disconnect()
  }
}
