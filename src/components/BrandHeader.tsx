import { TrainFront } from 'lucide-react'
import { SITE_PATHS } from '../lib/site'

export default function BrandHeader() {
  return <>
    <a className="brand-home" href={SITE_PATHS.home} aria-label="레일스케치 대문으로 가기" title="대문으로">
      <span className="brand-mark" aria-hidden="true"><TrainFront size={20} strokeWidth={2.2} aria-hidden="true"/></span>
      <span className="brand-name">레일스케치</span>
    </a>
  </>
}
