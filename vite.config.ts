import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const readData = (name: string): unknown => JSON.parse(readFileSync(here(`./public/data/${name}.json`), 'utf8'))
const count = (name: string): number => {
  const value = readData(name)
  if (!Array.isArray(value)) throw Error(`${name}.json 이 배열이 아닙니다.`)
  return value.length
}

/** 대문의 기준망 규모 문구는 빌드 시점의 정적 자료에서 계산한다(하드코딩 금지, #63). */
export function readBaselineStats() {
  const coverage = readData('coverage') as { asOf?: unknown; completeness?: unknown }
  if (typeof coverage.asOf !== 'string' || typeof coverage.completeness !== 'string') throw Error('coverage.json 의 asOf·completeness 가 없습니다.')
  return { lines: count('rail-lines'), stations: count('stations'), tracks: count('track-segments'), asOf: coverage.asOf, completeness: coverage.completeness }
}

export default defineConfig({
  plugins: [react()],
  define: { __BASELINE_STATS__: JSON.stringify(readBaselineStats()) },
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
