import { Fragment, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { ArrowRight, ChartNoAxesCombined, FolderOpen, Info, Moon, PencilRuler, Sun, TrainFront, type LucideProps } from 'lucide-react'
import { SITE_PATHS } from '../lib/site'
import { loadTheme, saveTheme, type Theme } from '../lib/theme'
import { VISUAL_TOKENS } from '../config'
import RailIcon from '../components/RailIcon'

export type BaselineStats = typeof __BASELINE_STATS__
/** body 는 문장(구) 단위 배열이다. 각 구는 한 덩어리로 줄바꿈되어 문장 중간에서 어색하게 끊기지 않는다(#65). */
type Card = { tone: 'blue' | 'green' | 'amber'; icon: ComponentType<LucideProps>; color: string; title: string; body: readonly string[]; cta: string; href: string }

const CARDS: readonly Card[] = [
  { tone: 'blue', icon: ChartNoAxesCombined, color: VISUAL_TOKENS.seoulMetro1Surface, title: '급행 비교부터 시작', body: ['합성 예제로 장거리 이동과 통과역 이용을 비교합니다.', '배차와 정차역을 바꾸며 차이를 확인하세요.'], cta: '급행 비교 체험', href: SITE_PATHS.expressExample },
  { tone: 'green', icon: PencilRuler, color: VISUAL_TOKENS.seoulMetro2Surface, title: '내 노선으로 비교', body: ['노선을 그리고 운행 가정을 입력합니다.', '같은 출발역과 도착역에서 대안을 비교하세요.'], cta: '편집기 열기', href: SITE_PATHS.editor },
  { tone: 'amber', icon: FolderOpen, color: VISUAL_TOKENS.seoulMetro3Surface, title: '저장한 작업 이어가기', body: ['이 브라우저에 저장한 시나리오를 엽니다.', '다른 기기의 작업은 JSON 파일로 가져오세요.'], cta: '작업 열기', href: SITE_PATHS.savedWork },
]

/** 대문의 사용 안내는 한두 문장만 둔다. 상세한 범위·한계는 출처 페이지에 있다(#65). */
const NOTICE = ['교차 검토와 도로 따라가기는 참고용입니다.', '작업은 이 브라우저에 저장되니 JSON으로 백업하세요.'] as const

const number = (value: number) => value.toLocaleString('ko-KR')
/** 한 구(phrase)를 줄바꿈 단위로 묶는다. 화면이 좁아 한 구도 넘치면 그 안에서만 단어 단위로 접힌다. */
const Phrases = ({ parts }: { parts: readonly ReactNode[] }) => <>{parts.map((part, index) => <Fragment key={index}>{index > 0 && ' '}<span className="phrase">{part}</span></Fragment>)}</>

export default function Landing({ stats = __BASELINE_STATS__ }: { stats?: BaselineStats }) {
  const [theme, setTheme] = useState<Theme>(() => loadTheme())
  useEffect(() => { document.documentElement.dataset.theme = theme; saveTheme(theme) }, [theme])
  return <div className="landing">
    <header className="landing-top">
      <a className="landing-brand" href={SITE_PATHS.home} aria-label="레일스케치 대문">
        <span className="landing-mark" aria-hidden="true"><TrainFront size={20} strokeWidth={2.2}/></span>
        <span className="landing-wordmark">레일스케치</span>
      </a>
      <nav className="landing-actions" aria-label="바로가기">
        <a className="landing-nav-link" href={SITE_PATHS.sources}>자료 범위와 출처</a>
        <button type="button" className="landing-icon-button" onClick={() => setTheme(value => value === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'} title={theme === 'dark' ? '라이트 모드' : '다크 모드'}>{theme === 'dark' ? <Sun size={17} aria-hidden="true"/> : <Moon size={17} aria-hidden="true"/>}</button>
      </nav>
    </header>
    <main className="landing-main">
      <section className="landing-hero" aria-labelledby="landing-title">
        <h1 id="landing-title">급행을 만들면 누구에게 유리할까요?</h1>
        <p className="landing-lede"><Phrases parts={['노선과 운행 조건을 바꾸고,', '각 통행의 이동시간과 필요한 편성을 같은 조건에서 비교하세요.']}/></p>
        <ul className="landing-stats" aria-label="기준망 규모">
          <li><strong>{number(stats.lines)}</strong>노선 항목</li>
          <li><strong>{number(stats.stations)}</strong>역</li>
          <li><strong>{number(stats.tracks)}</strong>선로 구간</li>
          <li className="landing-stat-date">{stats.asOf} 기준</li>
        </ul>
      </section>
      <section className="landing-cards" aria-label="시작하기">
        {CARDS.map(({ tone, icon: Icon, color, title, body, cta, href }) => <article className={`landing-card tone-${tone}`} key={title}>
          <div className="landing-card-head">
            <RailIcon className="landing-chip" icon={Icon} color={color} size={20}/>
            <h2>{title}</h2>
          </div>
          <p><Phrases parts={body}/></p>
          <a className="landing-cta" href={href} style={{ backgroundColor: color, color: '#ffffff' }}>{cta}<ArrowRight size={15} aria-hidden="true"/></a>
        </article>)}
      </section>
      <section className="landing-limits" aria-label="알아 두세요">
        <Info size={15} aria-hidden="true"/>
        <p><Phrases parts={NOTICE}/></p>
        <a className="landing-limits-link" href={SITE_PATHS.sources}>자료 범위와 출처<ArrowRight size={13} aria-hidden="true"/></a>
      </section>
    </main>
    <footer className="landing-footer">
      <nav className="landing-pill" aria-label="사이트 정보">
        <a href={SITE_PATHS.editor}>편집기</a>
        <a href={SITE_PATHS.sources}>자료 범위와 출처</a>
        <span>지도와 선로 © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a></span>
      </nav>
    </footer>
  </div>
}
