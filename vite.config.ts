import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // One page, no routes: a missing model file should be a 404, not index.html.
  appType: 'mpa',
  // Found up front: discovering these on first use would reload the page and lose the drawing.
  optimizeDeps: { include: ['@huggingface/transformers', 'pdfjs-dist', '@mediapipe/tasks-vision'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: { include: ['src/test/**/*.test.ts'] },
})
