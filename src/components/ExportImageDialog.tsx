import { useEffect, useMemo, useState } from 'react'
import { ImageDown, LoaderCircle, Maximize, Minus, Plus, RotateCw } from 'lucide-react'
import Modal from './Modal'
import { PRESETS, presetNote, presetSize, type ExportFormat, type ExportMode, type ExportScope, type PresetId, type Size } from '../lib/routeImage'
import type { ExportResult } from '../lib/routeImageExport'

export type ExportImageOptions = { preset: PresetId; includeBaseline: boolean; mode: ExportMode; scope?: ExportScope; format?: ExportFormat; schematicView?: 'route' | 'services' }
type Props = {
  /** 이미지를 만들 수 없는 이유(빈 노선 등). 있으면 저장 버튼을 막고 이유를 보여 준다. */
  blockReason: string | null
  schematicBlockReason?: string | null
  servicePatternBlockReason?: string | null
  excludedStationCount?: number
  networkBlockReason?: string | null
  networkSchematicBlockReason?: string | null
  networkExcludedStationCount?: number
  networkExcludedRouteCount?: number
  routeCount?: number
  viewport: Size
  busy: boolean
  error: string | null
  servicePatternsAvailable?: boolean
  onPreview?: (options: ExportImageOptions, signal: AbortSignal) => Promise<ExportResult>
  onExport: (options: ExportImageOptions, prepared?: ExportResult) => void
  onClose: () => void
}

/** 노선 이미지 내보내기 대화상자(#65): 범위·방식·크기와 기준망 표시 여부를 고른다. */
export default function ExportImageDialog({ blockReason, schematicBlockReason = null, servicePatternBlockReason = null, excludedStationCount = 0, networkBlockReason = null, networkSchematicBlockReason = null, networkExcludedStationCount = 0, networkExcludedRouteCount = 0, routeCount = 1, viewport, busy, error, servicePatternsAvailable = false, onPreview, onExport, onClose }: Props) {
  const [scope, setScope] = useState<ExportScope>('route')
  const [mode, setMode] = useState<ExportMode>('map')
  const [format, setFormat] = useState<ExportFormat>('png')
  const [preset, setPreset] = useState<PresetId>('x')
  const [includeBaseline, setIncludeBaseline] = useState(true)
  const [schematicView, setSchematicView] = useState<'route' | 'services'>('route')
  const [zoom, setZoom] = useState(100), [retry, setRetry] = useState(0)
  const activeBlockReason = scope === 'network' ? (mode === 'map' ? networkBlockReason : networkSchematicBlockReason) : (mode === 'map' ? blockReason : schematicView === 'services' ? servicePatternBlockReason : schematicBlockReason)
  const excluded = scope === 'network' ? networkExcludedStationCount : excludedStationCount
  const options = useMemo<ExportImageOptions>(() => ({ preset, includeBaseline, mode, scope, format, ...(mode === 'schematic' && scope === 'route' && schematicView === 'services' && { schematicView }) }), [preset, includeBaseline, mode, scope, format, schematicView])
  const [preview, setPreview] = useState<{ options: ExportImageOptions; result: ExportResult; url: string } | null>(null)
  const [previewError, setPreviewError] = useState<{ options: ExportImageOptions; message: string } | null>(null)
  const showing = preview?.options === options ? preview : null
  const previewRequired = !!onPreview && mode === 'schematic' && !activeBlockReason
  const previewMessage = previewError?.options === options ? previewError.message : null
  useEffect(() => {
    if (!onPreview || mode !== 'schematic' || activeBlockReason) return
    const controller = new AbortController()
    let url: string | null = null
    setPreview(null); setPreviewError(null); setZoom(100)
    void onPreview(options, controller.signal).then(result => {
      if (controller.signal.aborted) return
      url = URL.createObjectURL(result.blob)
      setPreview({ options, result, url })
    }).catch(reason => {
      if (!controller.signal.aborted) setPreviewError({ options, message: reason instanceof Error ? reason.message : '미리보기를 만들지 못했습니다.' })
    })
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [onPreview, mode, activeBlockReason, options, retry])
  return <Modal className="export-dialog" title="이미지로 내보내기" titleId="export-image-title" description="노선과 역을 이미지로 저장합니다." onClose={onClose} closeOnBackdrop={!busy} footer={<>
    {(error || previewMessage) && <p className="export-error" role="alert">{error || previewMessage}</p>}
    <div className="export-actions">
      <button type="button" className="export-cancel" onClick={onClose}>{busy ? '만들기 취소' : '취소'}</button>
      <button type="button" className="export-save modal-primary" onClick={() => showing ? onExport(options, showing.result) : onExport(options)} disabled={busy || !!activeBlockReason || previewRequired && !showing}>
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
      {mode === 'schematic' && scope === 'route' && servicePatternsAvailable && <fieldset className="export-options" disabled={busy}>
        <legend>구성</legend>
        <label><input type="radio" name="schematic-view" checked={schematicView === 'route'} onChange={() => setSchematicView('route')}/>노선 배치</label>
        <label><input type="radio" name="schematic-view" checked={schematicView === 'services'} onChange={() => setSchematicView('services')}/>운행 패턴</label>
      </fieldset>}
      {mode === 'schematic' && <p className="export-note">{scope === 'route' && schematicView === 'services' ? '같은 노선의 운행별 정차·통과역을 표시합니다.' : <>{scope === 'network' ? '여러 노선과 공유 환승역을 한 장에 표시합니다.' : '정차역 순서와 환승 노선을 표시합니다.'}{excluded > 0 && ` 선 밖 역 ${excluded}개는 제외합니다.`}{scope === 'network' && networkExcludedRouteCount > 0 && ` 정차역이 2개 미만인 노선 ${networkExcludedRouteCount}개는 제외합니다.`}</>}</p>}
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
      {previewRequired && <section className="export-preview" aria-label="노선도 미리보기">
        <div className="export-preview-toolbar"><strong>미리보기</strong><div>
          <button type="button" aria-label="미리보기 축소" title="축소" disabled={!showing || zoom <= 50} onClick={() => setZoom(n => Math.max(50, n - 50))}><Minus size={15}/></button>
          <button type="button" aria-label="미리보기 확대" title="확대" disabled={!showing || zoom >= 400} onClick={() => setZoom(n => Math.min(400, n + 50))}><Plus size={15}/></button>
          <button type="button" aria-label="미리보기 맞춤" title="맞춤" disabled={!showing} onClick={() => setZoom(100)}><Maximize size={15}/></button>
          {previewMessage && <button type="button" aria-label="미리보기 다시 만들기" title="다시 만들기" onClick={() => setRetry(n => n + 1)}><RotateCw size={15}/></button>}
        </div></div>
        <div className="export-preview-frame" tabIndex={showing ? 0 : undefined} aria-label="확대한 노선도 스크롤">
          {showing ? <div className="export-preview-image" style={{ width: `${zoom}%`, height: `${zoom}%` }}><img src={showing.url} alt="내보낼 노선도 미리보기"/></div> : <p role="status">{previewMessage ? '설정을 바꾸거나 다시 만들어 주세요.' : '미리보기를 만드는 중…'}</p>}
        </div>
      </section>}
  </Modal>
}
