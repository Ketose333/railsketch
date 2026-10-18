import { useState } from 'react'
import { ImageDown, LoaderCircle } from 'lucide-react'
import Modal from './Modal'
import { PRESETS, presetNote, presetSize, type ExportFormat, type ExportMode, type ExportScope, type PresetId, type Size } from '../lib/routeImage'

export type ExportImageOptions = { preset: PresetId; includeBaseline: boolean; mode: ExportMode; scope?: ExportScope; format?: ExportFormat }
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

/** 노선 이미지 내보내기 대화상자(#65): 범위·방식·크기와 기준망 표시 여부를 고른다. */
export default function ExportImageDialog({ blockReason, schematicBlockReason = null, excludedStationCount = 0, networkBlockReason = null, networkSchematicBlockReason = null, networkExcludedStationCount = 0, networkExcludedRouteCount = 0, routeCount = 1, viewport, busy, error, onExport, onClose }: Props) {
  const [scope, setScope] = useState<ExportScope>('route')
  const [mode, setMode] = useState<ExportMode>('map')
  const [format, setFormat] = useState<ExportFormat>('png')
  const [preset, setPreset] = useState<PresetId>('x')
  const [includeBaseline, setIncludeBaseline] = useState(true)
  const activeBlockReason = scope === 'network' ? (mode === 'map' ? networkBlockReason : networkSchematicBlockReason) : (mode === 'map' ? blockReason : schematicBlockReason)
  const excluded = scope === 'network' ? networkExcludedStationCount : excludedStationCount
  return <Modal className="export-dialog" title="이미지로 내보내기" titleId="export-image-title" description="노선과 역을 이미지로 저장합니다." onClose={onClose} closeOnBackdrop={!busy} footer={<>
    {error && <p className="export-error" role="alert">{error}</p>}
    <div className="export-actions">
      <button type="button" className="export-cancel" onClick={onClose}>{busy ? '만들기 취소' : '취소'}</button>
      <button type="button" className="export-save modal-primary" onClick={() => onExport({ preset, includeBaseline, mode, scope, format })} disabled={busy || !!activeBlockReason}>
        {busy ? <LoaderCircle className="spin" size={15} aria-hidden="true"/> : <ImageDown size={15} aria-hidden="true"/>}{busy ? '만드는 중…' : `${format.toUpperCase()} 저장`}
      </button>
    </div>
  </>}>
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
        {PRESETS.map(item => {
          const size = presetSize(item.id, viewport)
          return <label key={item.id} className={preset === item.id ? 'export-preset selected' : 'export-preset'}>
            <input type="radio" name="export-preset" value={item.id} checked={preset === item.id} onChange={() => setPreset(item.id)}/>
            <span className="export-preset-name">{item.label}<small>{presetNote(item.id, viewport)}</small></span>
            <span className="export-preset-size">{size.width}×{size.height}</span>
          </label>
        })}
      </fieldset>
      {mode === 'map' && <fieldset className="export-options" disabled={busy}>
        <legend className="visually-hidden">표시 항목</legend>
        <label><input type="checkbox" checked={includeBaseline} onChange={event => setIncludeBaseline(event.target.checked)}/>기준망 함께 표시(흐리게)</label>
      </fieldset>}
      {activeBlockReason && <p className="export-note" role="status">{activeBlockReason}</p>}
  </Modal>
}
