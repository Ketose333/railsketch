/// <reference types="vite/client" />

/** vite.config.ts 가 빌드 시점에 public/data 에서 계산해 넣는 기준망 규모(#63). */
declare const __BASELINE_STATS__: { lines: number; stations: number; tracks: number; asOf: string; completeness: string }
