import { useEffect, useRef, useState } from 'react'
import { ImageDown, LoaderCircle, X } from 'lucide-react'
import { PRESETS, presetNote, presetSize, type ExportFormat, type ExportMode, type ExportScope, type PresetId, type Size } from '../lib/routeImage'

export type ExportImageOptions = { preset: PresetId; includeBaseline: boolean; includeScenarioName: boolean; mode: ExportMode; scope?: ExportScope; format?: ExportFormat }
type Props = {
  /** 이미지를 만들 수 없는 이유(빈 노선 등). 있으면 저장 버튼을 막고 이유를 보여 준다. */
  blockReason: string | null
  schematicBlockReason?: string | null
  excludedStationCount?: number
  networkBlockReason?: string | null
  networkSchematicBlockReason?: string | null
  networkExcludedStationCount?: number
  networkExcludedRouteCount?: number
  routeCount?: number
  viewport: Size
  busy: boolean
  error: string | null
  onExport: (options: ExportImageOptions) => void
  onClose: () => void
}

/** 노선 이미지 내보내기 대화상자(#65): 크기 프리셋과 기준망·시나리오 이름 표시 여부를 고른다. */
export default function ExportImageDialog({ blockReason, schematicBlockReason = null, excludedStationCount = 0, networkBlockReason = null, networkSchematicBlockReason = null, networkExcludedStationCount = 0, networkExcludedRouteCount = 0, routeCount = 1, viewport, busy, error, onExport, onClose }: Props) {
  const [scope, setScope] = useState<ExportScope>('route')
  const [mode, setMode] = useState<ExportMode>('map')
  const [format, setFormat] = useState<ExportFormat>('png')
  const [preset, setPreset] = useState<PresetId>('x')
  const [includeBaseline, setIncludeBaseline] = useState(true)
  const [includeScenarioName, setIncludeScenarioName] = useState(true)
  const first = useRef<HTMLInputElement>(null)
  const activeBlockReason = scope === 'network' ? (mode === 'map' ? networkBlockReason : networkSchematicBlockReason) : (mode === 'map' ? blockReason : schematicBlockReason)
  const excluded = scope === 'network' ? networkExcludedStationCount : excludedStationCount
  useEffect(() => { first.current?.focus() }, [])
  useEffect(() => {
    // 만드는 중에도 닫을 수 있다(닫으면 App 이 작업을 취소하고 늦게 온 결과는 버린다).
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return <div className="modal-backdrop" onMouseDown={() => { if (!busy) onClose() }}>
    <div className="modal export-dialog" role="dialog" aria-modal="true" aria-labelledby="export-image-title" onMouseDown={event => event.stopPropagation()}>
      <div className="modal-header"><h2 id="export-image-title">이미지로 내보내기</h2><button className="icon-button" onClick={onClose} aria-label="닫기" title="닫기"><X size={16} aria-hidden="true"/></button></div>
      <p>노선과 역을 이미지로 저장합니다.</p>
      <fieldset className="export-options" disabled={busy}>
        <legend>범위</legend>
        <label><input type="radio" name="export-scope" value="route" checked={scope === 'route'} onChange={() => setScope('route')}/>선택 노선</label>
        <label><input type="radio" name="export-scope" value="network" checked={scope === 'network'} onChange={() => setScope('network')}/>전체 가상망 ({routeCount}개 노선)</label>
      </fieldset>
      <fieldset className="export-options" disabled={busy}>
        <legend>방식</legend>
        <label><input type="radio" name="export-mode" value="map" checked={mode === 'map'} onChange={() => { setMode('map'); setFormat('png') }}/>지도</label>
        <label><input type="radio" name="export-mode" value="schematic" checked={mode === 'schematic'} onChange={() => { setMode('schematic'); setFormat('svg') }}/>노선도</label>
      </fieldset>
      {mode === 'schematic' && <fieldset className="export-options" disabled={busy}>
        <legend>파일 형식</legend>
        <label><input type="radio" name="export-format" value="svg" checked={format === 'svg'} onChange={() => setFormat('svg')}/>SVG (확대·편집)</label>
        <label><input type="radio" name="export-format" value="png" checked={format === 'png'} onChange={() => setFormat('png')}/>PNG (이미지)</label>
      </fieldset>}
      {mode === 'schematic' && <p className="export-note">{scope === 'network' ? '여러 노선과 공유 환승역을 한 장에 표시합니다.' : '정차역 순서와 환승 노선을 표시합니다.'}{excluded > 0 && ` 선 밖 역 ${excluded}개는 제외합니다.`}{scope === 'network' && networkExcludedRouteCount > 0 && ` 정차역이 2개 미만인 노선 ${networkExcludedRouteCount}개는 제외합니다.`}</p>}
      <fieldset className="export-presets" disabled={busy}>
        <legend>크기</legend>
        {PRESETS.map((item, index) => {
          const size = presetSize(item.id, viewport)
          return <label key={item.id} className={preset === item.id ? 'export-preset selected' : 'export-preset'}>
            <input ref={index === 0 ? first : undefined} type="radio" name="export-preset" value={item.id} checked={preset === item.id} onChange={() => setPreset(item.id)}/>
            <span className="export-preset-name">{item.label}<small>{presetNote(item.id, viewport)}</small></span>
            <span className="export-preset-size">{size.width}×{size.height}</span>
          </label>
        })}
      </fieldset>
      <fieldset className="export-options" disabled={busy}>
        <legend className="visually-hidden">표시 항목</legend>
        {mode === 'map' && <label><input type="checkbox" checked={includeBaseline} onChange={event => setIncludeBaseline(event.target.checked)}/>기준망 함께 표시(흐리게)</label>}
        <label><input type="checkbox" checked={includeScenarioName} onChange={event => setIncludeScenarioName(event.target.checked)}/>시나리오 이름 표시</label>
      </fieldset>
      {activeBlockReason && <p className="export-note" role="status">{activeBlockReason}</p>}
      {error && <p className="export-error" role="alert">{error}</p>}
      <div className="export-actions">
        <button className="export-cancel" onClick={onClose}>{busy ? '만들기 취소' : '취소'}</button>
        <button className="export-save" onClick={() => onExport({ preset, includeBaseline, includeScenarioName, mode, scope, format })} disabled={busy || !!activeBlockReason}>
          {busy ? <LoaderCircle className="spin" size={15} aria-hidden="true"/> : <ImageDown size={15} aria-hidden="true"/>}{busy ? '만드는 중…' : `${format.toUpperCase()} 저장`}
        </button>
      </div>
    </div>
  </div>
}
