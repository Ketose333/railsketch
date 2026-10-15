import subsetCss from 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css?raw'
import { svgText, type SvgFont, type SvgText } from './svgScene'

const fontUrls = import.meta.glob<string>('/node_modules/pretendard/dist/web/variable/woff2-dynamic-subset/*.woff2', { query: '?url', import: 'default', eager: true })
export const SVG_FONT_FILE_LIMIT = 256 * 1024
export const SVG_FONT_TOTAL_LIMIT = 2 * 1024 * 1024
type Subset = { url: string; range: string; ranges: [number, number][] }

/** 빌드에 포함된 고정 CSS만 해석한다. 사용자가 고른 URL·CSS는 읽지 않는다. */
const subsets: Subset[] = [...subsetCss.matchAll(/src:\s*url\(\.\/woff2-dynamic-subset\/(PretendardVariable\.subset\.\d+\.woff2)\)[^;]*;\s*unicode-range:\s*([^;]+);/g)].map(match => ({
  url: fontUrls[`/node_modules/pretendard/dist/web/variable/woff2-dynamic-subset/${match[1]}`], range: match[2],
  ranges: match[2].split(',').map(part => { const [first, last] = part.trim().slice(2).split('-').map(value => parseInt(value, 16)); return [first, last ?? first] }),
}))

export function requiredSvgFontSubsets(texts: string[], selfContained = true): Subset[] {
  const points = new Set([...svgText(texts.join(''))].map(char => char.codePointAt(0)!))
  const needed = subsets.filter(subset => [...points].some(point => subset.ranges.some(([first, last]) => point >= first && point <= last)))
  const missing = [...points].filter(point => !needed.some(subset => subset.ranges.some(([first, last]) => point >= first && point <= last)))
  if (selfContained && missing.length) throw Error(`SVG 내장 글꼴이 지원하지 않는 문자가 있습니다: ${missing.slice(0, 5).map(point => `U+${point.toString(16).toUpperCase()}`).join(', ')}. PNG를 선택해 주세요.`)
  if (needed.length > 64) throw Error('필요한 글꼴 조각이 너무 많습니다. 노선·역 이름을 줄여 주세요.')
  return needed
}

const base64 = (bytes: Uint8Array) => {
  let binary = ''
  for (let start = 0; start < bytes.length; start += 8192) binary += String.fromCharCode(...bytes.subarray(start, start + 8192))
  return btoa(binary)
}

/** 실제 그린 글자만 필요한 WOFF2 조각을 내장한다. 실패·취소 시 나머지 요청도 함께 중단한다. */
export async function embedSvgFonts(texts: SvgText[], signal?: AbortSignal, selfContained = true): Promise<SvgFont[]> {
  const needed = requiredSvgFontSubsets(texts.map(item => item.text), selfContained)
  const requests = [
    ...(texts.some(item => item.family === 'display') ? [{ family: 'display' as const, weight: '800', url: `${import.meta.env.BASE_URL}fonts/SeoulNamsanEB-ksx1001.woff2` }] : []),
    ...needed.map(subset => ({ family: 'body' as const, weight: '45 920', url: subset.url, unicodeRange: subset.range })),
  ]
  const controller = new AbortController(), relay = () => controller.abort(signal?.reason)
  if (signal?.aborted) relay()
  signal?.addEventListener('abort', relay, { once: true })
  let total = 0
  const readFont = async (response: Response): Promise<Uint8Array> => {
    const reader = response.body?.getReader(), chunks: Uint8Array[] = []
    let length = 0
    try {
      if (reader) while (true) {
        const result = await reader.read()
        if (result.done) break
        length += result.value.length; total += result.value.length
        if (length > SVG_FONT_FILE_LIMIT || total > SVG_FONT_TOTAL_LIMIT) throw Error('노선도 글꼴이 크기 상한을 초과했습니다.')
        chunks.push(result.value)
      }
      const bytes = new Uint8Array(length)
      let offset = 0
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
      return bytes
    } finally { await reader?.cancel().catch(() => {}); reader?.releaseLock() }
  }
  try {
    const fonts: SvgFont[] = []
    for (let start = 0; start < requests.length; start += 4) {
      fonts.push(...await Promise.all(requests.slice(start, start + 4).map(async request => {
        const response = await fetch(request.url, { signal: controller.signal })
        if (!response.ok) throw Error('노선도 글꼴을 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요.')
        const length = Number(response.headers.get('content-length'))
        if (length > SVG_FONT_FILE_LIMIT) throw Error('노선도 글꼴 파일이 크기 상한을 초과했습니다.')
        const bytes = await readFont(response)
        if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'wOF2') throw Error('노선도 글꼴 파일이 올바르지 않습니다.')
        if (controller.signal.aborted) throw controller.signal.reason
        return { ...request, data: base64(bytes) }
      })))
    }
    return fonts
  } finally { signal?.removeEventListener('abort', relay); controller.abort() }
}
