const BLOCK = /<\/?(?:p|h[1-6]|li|ul|ol|dl|dt|dd|div|section|article|aside|header|footer|main|nav|blockquote|summary|details|table|tr|td|th|button|figcaption|br)\b[^>]*>/gi

/**
 * 마크업의 화면 글자. 인라인 태그(span·strong·a 등) 경계에서는 textContent 처럼 아무것도 덧붙이지 않아
 * 빠진 띄어쓰기가 그대로 드러나고, 블록 태그 경계는 줄바꿈으로 나눈다(제목과 문단은 원래 다른 줄).
 */
export function textOf(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/gi, '')
    .replace(BLOCK, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
}

/**
 * 문장이나 구 사이 띄어쓰기가 빠져 한글끼리 붙은 곳(#65).
 * 한계: 규칙 기반 근사다. 종결어미가 '니다', '세요'가 아닌 문장(예: '했다조사')이나 쉼표 없이 이어진 구
 * (예: '수이며운행')는 잡지 못한다. 한글 바로 뒤 영문(예: '저장JSON')은 조사 뒤에 영문이 오는 표기가 거의 없어
 * 함께 검사하되, 'OSM(ODbL)'처럼 괄호가 끼면 붙음으로 보지 않는다. 예: "아닙니다.조사", "그리고,기존"처럼 문장부호 양옆이 한글이거나
 * 종결어미 '니다'·'세요' 바로 뒤에 한글이 오는 경우. 찾은 부분을 앞뒤 몇 글자와 함께 돌려준다.
 */
export function joinedSentences(text: string): string[] {
  const found: string[] = []
  for (const pattern of [/[가-힣][.?!,][가-힣]/g, /(?:니다|세요)[가-힣]/g, /[가-힣][A-Za-z]/g]) {
    for (const match of text.matchAll(pattern)) found.push(text.slice(Math.max(0, match.index - 8), match.index + match[0].length + 8))
  }
  return found
}

/**
 * 화면 고정 문구에서 줄이기로 한 문장부호(#65): em dash(—), en dash(–)는 쓰지 않고, 가운뎃점(·)은
 * 공식 노선명처럼 원래 표기에 들어 있는 허용 목록(allow) 안에서만 쓴다. 허용 표기를 지운 뒤 남은 위치를 돌려준다.
 */
export function decorativePunctuation(text: string, allow: readonly string[] = []): string[] {
  let rest = text
  for (const phrase of allow) rest = rest.split(phrase).join(' ')
  return [...rest.matchAll(/[·—–]/g)].map(match => rest.slice(Math.max(0, match.index - 10), match.index + 11))
}
