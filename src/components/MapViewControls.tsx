import type { StationNameMode } from '../lib/editorView'

type Props = { stationNameMode: StationNameMode; onStationNameMode: (mode: StationNameMode) => void; viewing: boolean; onViewing: () => void }
export default function MapViewControls({ stationNameMode, onStationNameMode, viewing, onViewing }: Props) {
  return <div className="map-view-controls">
    <label>역명 <select aria-label="지도 역명 표시" value={stationNameMode} onChange={event => onStationNameMode(event.target.value as StationNameMode)}><option value="all">전체 표시</option><option value="selected">선택한 역만</option><option value="hidden">텍스트 숨김</option></select></label>
    <button className="tool" aria-pressed={viewing} onClick={onViewing}>{viewing ? '편집으로 돌아가기' : '감상용 보기'}</button>
    <span className="key-hint" title="1–4 또는 Z/X/C/V: 도구 선택 · Delete: 선택 역/선형 점 삭제, 곡선 해제 · 선 구간/기준망 역은 삭제 불가 안내 · 방향키 / WASD: 지도 이동">1–4 / Z X C V 도구 · Delete 선택 항목 동작 · 방향키 / WASD 이동</span>
  </div>
}
