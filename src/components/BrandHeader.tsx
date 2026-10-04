import { TrainFront } from 'lucide-react'
import { SITE_PATHS } from '../lib/site'

/**
 * 편집기 상단 브랜드: 워드마크는 대문으로 가고, 조사 중 자료 배지를 늘 보여 준다(#63).
 * 자료 범위·출처 링크는 대문에서 접근하므로 편집기 머리에는 두지 않는다(#65). 지도 출처 표기(ODbL)는 지도 컨트롤에 남는다.
 */
export default function BrandHeader() {
  return <>
    <a className="brand-home" href={SITE_PATHS.home} aria-label="레일스케치 대문으로 가기" title="대문으로">
      <span className="brand-mark" aria-hidden="true"><TrainFront size={20} strokeWidth={2.2} aria-hidden="true"/></span>
      <span className="brand-name">레일스케치</span>
    </a>
    <div className="brand-copy">
      <span className="draft-badge" title="기준망은 조사 중(draft) 자료이며 전수성을 인증하지 않습니다.">자료 조사 중</span>
    </div>
  </>
}
