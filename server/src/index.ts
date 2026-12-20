import 'dotenv/config'
import { createServer } from 'node:http'
import express from 'express'
import { Server } from 'socket.io'
import { register } from './rooms'
const app = express(),
  http = createServer(app)
const origins = process.env.ALLOWED_ORIGINS?.split(',')
  .map((s) => s.trim())
  .filter(Boolean)
const io = new Server(http, {
  maxHttpBufferSize: 16384,
  cors: { origin: origins?.length ? origins : true },
  allowRequest: (req, cb) =>
    cb(null, !origins?.length || !req.headers.origin || origins.includes(req.headers.origin)),
})
const manager = await register(io)
app.get('/health', (_, res) => {
  res.json({ ok: true })
})
if (process.argv.includes('--dev')) {
  const { createServer: createVite } = await import('vite')
  const vite = await createVite({
    configFile: 'client/vite.config.ts',
    server: { middlewareMode: true, hmr: { server: http } },
    appType: 'spa',
  })
  app.use(vite.middlewares)
} else app.use(express.static('client/dist'))
const port = Number(process.env.PORT || 5173)
http.listen(port, process.env.HOST || '0.0.0.0', () => console.log('Room 207 • http://localhost:' + port))
process.once('SIGTERM', () => {
  manager.close()
  io.close()
  http.close(() => process.exit(0))
})
