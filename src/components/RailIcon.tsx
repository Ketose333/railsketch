import type { ComponentType } from 'react'
import type { LucideProps } from 'lucide-react'
import { contrastTextColor } from '../lib/colorContrast'

/** 노선 역할색을 같은 타일 형태로 보여 주는 장식 아이콘. 의미는 옆 제목이 전달한다. */
export default function RailIcon({ icon: Icon, color, size = 18, className = '' }: { icon: ComponentType<LucideProps>; color: string; size?: number; className?: string }) {
  return <span className={`rail-icon ${className}`.trim()} style={{ backgroundColor: color, color: contrastTextColor(color) }} aria-hidden="true"><Icon size={size} strokeWidth={2}/></span>
}
