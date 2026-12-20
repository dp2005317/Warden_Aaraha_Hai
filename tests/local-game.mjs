import { createServer } from 'node:http'
import { once } from 'node:events'
import express from 'express'
import { Server } from 'socket.io'
import { register } from '../server/src/rooms.ts'

export async function localGame() {
  const app = express()
  app.use(express.static('client/dist'))
  const http = createServer(app),
    io = new Server(http),
    manager = await register(io)
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')

  return {
    base: 'http://127.0.0.1:' + http.address().port + '/',
    rooms: manager.rooms,
    close() {
      manager.close()
      io.close()
    },
  }
}
