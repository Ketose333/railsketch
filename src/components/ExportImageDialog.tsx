
type Props = {
  /** 이미지를 만들 수 없는 이유(빈 노선 등). 있으면 저장 버튼을 막고 이유를 보여 준다. */
  blockReason: string | null
  schematicBlockReason?: string | null
  excludedStationCount?: number
  viewport: Size
  busy: boolean
  error: string | null
  onClose: () => void
}

  const [mode, setMode] = useState<ExportMode>('map')
  const [preset, setPreset] = useState<PresetId>('x')
  const [includeBaseline, setIncludeBaseline] = useState(true)
      <fieldset className="export-options" disabled={busy}>
        <legend>방식</legend>
      </fieldset>
      <fieldset className="export-presets" disabled={busy}>
        <legend>크기</legend>
          const size = presetSize(item.id, viewport)
          return <label key={item.id} className={preset === item.id ? 'export-preset selected' : 'export-preset'}>
            <span className="export-preset-name">{item.label}<small>{presetNote(item.id, viewport)}</small></span>
            <span className="export-preset-size">{size.width}×{size.height}</span>
          </label>
        })}
      </fieldset>
        <legend className="visually-hidden">표시 항목</legend>
      {activeBlockReason && <p className="export-note" role="status">{activeBlockReason}</p>}
}
