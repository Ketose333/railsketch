import { PRESETS, presetNote, presetSize, type ExportFormat, type ExportMode, type ExportScope, type PresetId, type Size } from '../lib/routeImage'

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
  onClose: () => void
}

/** 노선 이미지 내보내기 대화상자: 범위·방식·크기와 기준망 표시 여부를 고른다. */
  const [scope, setScope] = useState<ExportScope>('route')
  const [mode, setMode] = useState<ExportMode>('map')
  const [format, setFormat] = useState<ExportFormat>('png')
  const [preset, setPreset] = useState<PresetId>('x')
  const [includeBaseline, setIncludeBaseline] = useState(true)
      <fieldset className="export-options" disabled={busy}>
        <legend>범위</legend>
        <label><input type="radio" name="export-scope" value="route" checked={scope === 'route'} onChange={() => setScope('route')}/>선택 노선</label>
        <label><input type="radio" name="export-scope" value="network" checked={scope === 'network'} onChange={() => setScope('network')}/>전체 가상망 ({routeCount}개 노선)</label>
      </fieldset>
      <fieldset className="export-options" disabled={busy}>
        <legend>방식</legend>
        <label><input type="radio" name="export-mode" value="schematic" checked={mode === 'schematic'} onChange={() => { setMode('schematic'); setFormat('svg') }}/>노선도</label>
      </fieldset>
      {mode === 'schematic' && <fieldset className="export-options" disabled={busy}>
        <legend>파일 형식</legend>
        <label><input type="radio" name="export-format" value="svg" checked={format === 'svg'} onChange={() => setFormat('svg')}/>SVG (확대·편집)</label>
        <label><input type="radio" name="export-format" value="png" checked={format === 'png'} onChange={() => setFormat('png')}/>PNG (이미지)</label>
      </fieldset>}
      <fieldset className="export-presets" disabled={busy}>
        <legend>크기</legend>
          const size = presetSize(item.id, viewport)
          return <label key={item.id} className={preset === item.id ? 'export-preset selected' : 'export-preset'}>
            <span className="export-preset-name">{item.label}<small>{presetNote(item.id, viewport)}</small></span>
            <span className="export-preset-size">{size.width}×{size.height}</span>
          </label>
        })}
      </fieldset>
      {mode === 'map' && <fieldset className="export-options" disabled={busy}>
        <legend className="visually-hidden">표시 항목</legend>
      </fieldset>}
      {activeBlockReason && <p className="export-note" role="status">{activeBlockReason}</p>}
}
