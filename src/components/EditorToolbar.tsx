import { CirclePlus, Link, MousePointer2, Redo2, Spline, Undo2, type LucideIcon } from 'lucide-react'

export type Mode = 'select' | 'draw' | 'station' | 'connect'


const TOOLS: { mode: Mode; icon: LucideIcon; label: string; compactLabel: string; keys: string }[] = [
  { mode: 'select', icon: MousePointer2, label: '선택과 이동', compactLabel: '선택', keys: '1 / Z' },
  { mode: 'draw', icon: Spline, label: '선 그리기', compactLabel: '그리기', keys: '2 / X' },
  { mode: 'station', icon: CirclePlus, label: '역 추가', compactLabel: '역 추가', keys: '3 / C' },
]

  return <div className="toolbar" role="toolbar" aria-label="지도 편집 도구">
      <button className="tool" disabled={viewing || !canUndo} onClick={undo} title="실행 취소" aria-label="실행 취소" aria-keyshortcuts="Control+Z Meta+Z"><Undo2 size={16} aria-hidden="true"/><span className="tool-label">실행 취소</span><span className="tool-label-compact" aria-hidden="true">취소</span></button>
      <button className="tool" disabled={viewing || !canRedo} onClick={redo} title="다시 실행" aria-label="다시 실행" aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"><Redo2 size={16} aria-hidden="true"/><span className="tool-label">다시 실행</span><span className="tool-label-compact" aria-hidden="true">다시</span></button>
    </div>
}
