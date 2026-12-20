import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react(), tailwindcss()],
  envDir: '..',
  optimizeDeps: { entries: ['index.html', 'src/game/World.tsx'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 2600 },
})
