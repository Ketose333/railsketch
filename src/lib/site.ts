/** 사이트 경로(#63). 대문은 `/`, 편집기는 `/editor`, 출처는 `/data-sources`(Cloudflare Pages가 .html을 생략해 제공). */
const BASE = import.meta.env.BASE_URL

export const SITE_PATHS = {
  home: BASE,
  editor: `${BASE}editor`,
  expressExample: `${BASE}editor?example=express`,
  savedWork: `${BASE}editor?open=saved`,
  sources: `${BASE}data-sources`,
} as const

/** 편집기를 열 때 저장된 작업 목록을 바로 띄울지(대문의 '저장한 작업 열기'). */
export function opensSavedOnStart(search: string): boolean {
  try { return new URLSearchParams(search).get('open') === 'saved' } catch { return false }
}

/** A saved-work request always takes precedence over a simultaneous example request. */
export function opensExpressExampleOnStart(search: string): boolean {
  try { return !opensSavedOnStart(search) && new URLSearchParams(search).get('example') === 'express' } catch { return false }
}
