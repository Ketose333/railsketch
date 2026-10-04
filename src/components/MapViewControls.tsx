import type { StationNameMode } from '../lib/editorView'

  return <div className="map-view-controls">
    <label>역명 <select aria-label="지도 역명 표시" value={stationNameMode} onChange={event => onStationNameMode(event.target.value as StationNameMode)}><option value="all">전체 표시</option><option value="selected">선택한 역만</option><option value="hidden">텍스트 숨김</option></select></label>
    <button className="tool" aria-pressed={viewing} onClick={onViewing}>{viewing ? '편집으로 돌아가기' : '감상용 보기'}</button>
  </div>
}
