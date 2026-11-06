import type { ComponentType } from 'react'
import { Layers, Map as MapIcon, MousePointerClick, Route, type LucideProps } from 'lucide-react'

/** 좁은 화면(≤750px)에서 지도 위에 띄울 패널 하나. 'map' 이면 패널 없이 지도만 보인다(#89). */
export type MobilePanel = 'map' | 'layers' | 'route' | 'selection'

const ITEMS: readonly { id: MobilePanel; label: string; icon: ComponentType<LucideProps>; editing?: true }[] = [
  { id: 'map', label: '지도', icon: MapIcon },
  { id: 'layers', label: '기준망', icon: Layers },
  { id: 'route', label: '내 노선', icon: Route, editing: true },
  { id: 'selection', label: '선택', icon: MousePointerClick, editing: true },
]

/** 감상 모드에서는 편집 패널이 없으므로 지도·기준망만 고른다. */
export const visibleMobilePanel = (panel: MobilePanel, viewing: boolean): MobilePanel => viewing && (panel === 'route' || panel === 'selection') ? 'map' : panel

type Props = { value: MobilePanel; onChange: (panel: MobilePanel) => void; viewing: boolean; hasSelection: boolean }

/** 데스크톱에서는 CSS로 숨기고, 좁은 화면에서만 하단 전환 막대로 보인다. */
export default function MobilePanelTabs({ value, onChange, viewing, hasSelection }: Props) {
  const current = visibleMobilePanel(value, viewing)
  return <nav className="mobile-panel-tabs" aria-label="화면 전환">
    {ITEMS.filter(item => !viewing || !item.editing).map(({ id, label, icon: Icon }) => <button key={id} type="button" className={current === id ? 'active' : undefined} aria-current={current === id ? 'true' : undefined} onClick={() => onChange(id)}>
      <Icon size={18} aria-hidden="true"/>
      <span>{label}</span>
      {id === 'selection' && hasSelection && <span className="mobile-tab-dot" role="img" aria-label="선택한 항목 있음"/>}
    </button>)}
  </nav>
}
