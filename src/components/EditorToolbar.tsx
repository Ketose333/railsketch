import { CirclePlus, Link, MousePointer2, Redo2, Spline, Undo2, type LucideIcon } from 'lucide-react'

export type Mode = 'select' | 'draw' | 'station' | 'connect'

type Props = { viewing?: boolean; canConnect?: boolean; mode: Mode; setMode: (mode: Mode) => void; canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void }

const TOOLS: { mode: Mode; icon: LucideIcon; label: string; compactLabel: string; keys: string }[] = [
  { mode: 'select', icon: MousePointer2, label: '선택과 이동', compactLabel: '선택', keys: '1 / Z' },
  { mode: 'draw', icon: Spline, label: '선 그리기', compactLabel: '그리기', keys: '2 / X' },
  { mode: 'station', icon: CirclePlus, label: '역 추가', compactLabel: '역 추가', keys: '3 / C' },
  { mode: 'connect', icon: Link, label: '환승 연결', compactLabel: '환승', keys: '4 / V' },
]

export default function EditorToolbar({ viewing = false, canConnect = true, mode, setMode, canUndo, canRedo, undo, redo }: Props) {
  return <div className="toolbar" role="toolbar" aria-label="지도 편집 도구">
    <div className="toolbar-tools" role="group" aria-label="편집 모드">
      {TOOLS.map(tool => <button key={tool.mode} disabled={viewing || (tool.mode === 'connect' && !canConnect)} className={mode === tool.mode ? 'tool active' : 'tool'} aria-label={tool.label} aria-pressed={mode === tool.mode} aria-keyshortcuts={tool.keys.replaceAll(' / ', ' ')} title={tool.mode === 'connect' && !canConnect ? '연결할 가상 역을 먼저 선택하세요.' : `${tool.label} (${tool.keys})`} onClick={() => setMode(tool.mode)}><tool.icon size={16} aria-hidden="true"/><span className="tool-label">{tool.label}</span><span className="tool-label-compact" aria-hidden="true">{tool.compactLabel}</span><kbd className="toolbar-key-hint">{tool.keys}</kbd></button>)}
    </div>
    <div className="toolbar-history" role="group" aria-label="편집 기록">
      <button className="tool" disabled={viewing || !canUndo} onClick={undo} title="실행 취소" aria-label="실행 취소" aria-keyshortcuts="Control+Z Meta+Z"><Undo2 size={16} aria-hidden="true"/><span className="tool-label">실행 취소</span><span className="tool-label-compact" aria-hidden="true">취소</span></button>
      <button className="tool" disabled={viewing || !canRedo} onClick={redo} title="다시 실행" aria-label="다시 실행" aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"><Redo2 size={16} aria-hidden="true"/><span className="tool-label">다시 실행</span><span className="tool-label-compact" aria-hidden="true">다시</span></button>
    </div>
  </div>
}
