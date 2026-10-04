import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      // 대문(index)·편집기(editor → /editor)·출처(data-sources → /data-sources) 멀티 페이지.
      input: { index: here('./index.html'), editor: here('./editor.html'), sources: here('./data-sources.html') },
      // Official ESM and worker import the same static shared module instead of bundling a second copy.
      external: ['maplibre-gl'],
      output: { paths: { 'maplibre-gl': '/maplibre-gl.mjs' } },
    },
  },
})
