import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import SoloChip from './SoloChip'

describe('solo chip (#65)', () => {
  it('names the solo line and offers a way back to the full network', () => {
    const html = renderToStaticMarkup(<SoloChip line={{ name: '2호선', trackSegmentIds: ['t1'], geometry: null }} onExit={() => {}}/>)
    expect(html).toContain('role="status"')
    expect(html).toMatch(/<strong>2호선<\/strong>만 보는 중/)
    expect(html).toContain('전체 보기')
    expect(html).not.toContain('선로 매핑 없음')
  })
  it('says when only stations can be shown', () => {
    expect(renderToStaticMarkup(<SoloChip line={{ name: '구상선', geometry: null }} onExit={() => {}}/>)).toContain('선로 매핑 없음, 역만 표시')
  })
})
