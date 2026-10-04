import { Eye, X } from 'lucide-react'
import type { RailLine } from '../types'

/** '이 노선만 보기' 중임을 지도 위에 알리고 바로 전체 보기로 돌아가게 한다(#65). */
export default function SoloChip({ line, onExit }: { line: Pick<RailLine, 'name' | 'trackSegmentIds' | 'geometry'>; onExit: () => void }) {
  const mapped = !!line.trackSegmentIds?.length
  return <div className="solo-chip" role="status">
    <Eye size={14} aria-hidden="true"/>
    <span><strong>{line.name}</strong>만 보는 중{!mapped && <small>{line.geometry ? ' (선로 매핑 없음, 개략 선형과 역만 표시)' : ' (선로 매핑 없음, 역만 표시)'}</small>}</span>
    <button type="button" onClick={onExit}><X size={13} aria-hidden="true"/>전체 보기</button>
  </div>
}
