import type { StationNameMode } from '../lib/editorView'
import type { Scenario } from '../types'

type Props = { stationNameMode: StationNameMode; onStationNameMode: (mode: StationNameMode) => void; viewing: boolean; scenario: Scenario; onSelectRoute: (id: string) => void; onViewing: () => void }
export default function MapViewControls({ stationNameMode, onStationNameMode, viewing, scenario, onSelectRoute, onViewing }: Props) {
  return <div className="map-view-controls">
    <label>역명 <select aria-label="지도 역명 표시" value={stationNameMode} onChange={event => onStationNameMode(event.target.value as StationNameMode)}><option value="all">전체 표시</option><option value="selected">선택한 역만</option><option value="hidden">텍스트 숨김</option></select></label>
    {viewing && scenario.routes.length > 1 && <label>노선 <select aria-label="감상용 노선 선택" value={scenario.routes[0].id} onChange={event => onSelectRoute(event.target.value)}>{scenario.routes.map((route, index) => <option key={route.id} value={route.id}>{route.name} (노선 {index + 1})</option>)}</select></label>}
    <button className="tool" aria-pressed={viewing} onClick={onViewing}>{viewing ? '편집으로 돌아가기' : '감상용 보기'}</button>
    <span className="key-hint" title="1–4 또는 Z/X/C/V: 도구 선택 · Delete: 선택 역/선형 점 삭제, 곡선 해제 · 선 구간/기준망 역은 삭제 불가 안내 · 방향키 / WASD: 지도 이동">1–4 / Z X C V 도구 · Delete 선택 항목 동작 · 방향키 / WASD 이동</span>
  </div>
}
