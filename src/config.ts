import type { NetworkStatus, RailLine } from './types'

export const STATUS: { key: NetworkStatus; label: string }[] = [
  { key: 'operating', label: '운영 중' },
  { key: 'construction', label: '공사 중' },
  { key: 'approved', label: '승인' },
  { key: 'basic_plan', label: '기본계획' },
  { key: 'network_plan', label: '망 계획' },
  { key: 'concept', label: '구상' },
]

/** 서울시 「서울 지하철 노선도 디자인」 노선별 색상값 배포 문서(2025, news.seoul.go.kr/culture/archives/522224 첨부). */
export const SEOUL_LINE_COLORS_PDF = 'https://news.seoul.go.kr/culture/files/2025/05/68219503904018.57272657.pdf'
/** GTX-A 운영사(SG레일) 공식 홈페이지 자료실 「노선표」 이미지의 범례 색. */
export const GTX_A_ROUTE_MAP = 'https://www.gtx-a.com/libraryDetail.do?boardId=2'
/** 대전 1호선 운영기관(대전교통공사) 공식 홈페이지 CI 안내. */
export const DAEJEON_TRANSIT_CI = 'https://www.djtc.kr/kor/page.do?menuIdx=458'
/** 인천공항 공식 자기부상열차 노선 안내. */
export const INCHEON_AIRPORT_MAGLEV_MAP = 'https://www.airport.kr/ap_ko/985/subview.do'
/** 광주교통공사 사이버스테이션의 1호선 노선도. */
export const GWANGJU_TRANSIT_MAP = 'https://www.grtc.co.kr/cyber?timetable=2'
/** 대구교통공사 공식 도시철도 노선도. */
export const DAEGU_TRANSIT_MAP = 'https://www.dtro.or.kr/cmsh/dtro.or.kr/html/nosundo.html'
/** 부산교통공사 전동차 내 노선도 및 노선별 내려받기. */
export const BUSAN_TRANSIT_MAP = 'https://www2.humetro.busan.kr/homepage/manage/page/subLocation.do?menu_no=10010101'
/** 한국철도공사 대구권 광역철도 노선도. */
export const KORAIL_DAEGU_TRANSIT_MAP = 'https://info.korail.com/info/contents.do?key=2952'
/** 한국철도공사 경남권 광역철도 노선도. */
export const KORAIL_GYEONGNAM_TRANSIT_MAP = 'https://info.korail.com/info/contents.do?key=2951'
/** 양산선이 실린 부산교통공사의 현행 사이버스테이션 노선도. */
export const BUSAN_CYBER_STATION = 'https://www.humetro.busan.kr/homepage/cyberstation/map.do'
/** 부산김해경전철 운영사의 공식 노선도. */
export const BUSAN_GIMHAE_TRANSIT_MAP = 'https://www.bglrt.com/00012.web'

/** inferred: 공식 문서가 이 노선 id 를 직접 지정하지 않아 같은 계통의 공식색을 준용(추정)한 경우. */
export type LineColor = { color: string; badge?: string; source: string; sourceNote: string; inferred?: true }

/**
 * 공식 출처에서 확인한 노선색만 둔다. 키는 public/data/rail-lines.json 의 id.
 * 여기에 없는 노선(경부선 일반, KTX 계통, 계획·구상 노선 등)은 공식색을 주장하지 않고 중립색을 쓴다.
 */
export const LINE_COLORS: Record<string, LineColor> = {
  'seoul-metro-1': { color: '#004A85', badge: '1', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 1쪽, RGB 0/74/133' },
  'seoul-metro-2': { color: '#00A23F', badge: '2', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 1쪽, RGB 0/162/63' },
  'seoul-metro-3': { color: '#ED6C00', badge: '3', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 1쪽, RGB 237/108/0' },
  'seoul-metro-4': { color: '#009BCE', badge: '4', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 1쪽, RGB 0/155/206' },
  'seoul-metro-5': { color: '#794698', badge: '5', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 1쪽, RGB 121/70/152' },
  'seoul-metro-6': { color: '#7C4932', badge: '6', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 1쪽, RGB 124/73/50' },
  'seoul-metro-7': { color: '#6E7E31', badge: '7', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 1쪽, RGB 110/126/49' },
  'seoul-metro-8': { color: '#D11D70', badge: '8', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 1쪽, RGB 209/29/112' },
  'seoul-metro-9': { color: '#A49D87', badge: '9', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 1쪽, RGB 164/157/135' },
  'korail-gyeongui-jungang-main': { color: '#6AC2B3', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 2쪽 경의중앙, RGB 106/194/179' },
  // 경의선 물리 시설은 같은 이름의 여객 계통(경의·중앙선) 색을 준용해 지도와 노선도에서 같은 색으로 보인다(2026-10-03 사용자 지시).
  'korail-gyeongui-line': { color: '#6AC2B3', source: SEOUL_LINE_COLORS_PDF, sourceNote: '경의중앙선 공식색 준용(추정), 서울시 노선색 2쪽 RGB 106/194/179. 시설 표시색이며 운행 연결 근거 아님', inferred: true },
  'korail-gyeongui-seoul-branch': { color: '#6AC2B3', source: SEOUL_LINE_COLORS_PDF, sourceNote: '경의중앙선 공식색 준용(추정), 서울시 노선색 2쪽 RGB 106/194/179', inferred: true },
  'arex-airport-railroad': { color: '#0079AC', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 2쪽 공항철도, RGB 0/121/172' },
  'korail-suin-bundang': { color: '#ECA300', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 2쪽 수인분당, RGB 236/163/0' },
  'shinbundang': { color: '#B81B30', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 2쪽 신분당, RGB 184/27/48' },
  'incheon-metro-1': { color: '#B4C7E7', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 2쪽 인천 1, RGB 180/199/231' },
  'ui-sinseol': { color: '#BACC50', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 3쪽 우이신설, RGB 186/204/80' },
  'sillim': { color: '#5E7DBB', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 3쪽 신림, RGB 94/125/187' },
  'uijeongbu-lrt': { color: '#F0831E', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 3쪽 의정부, RGB 240/131/30' },
  'yongin-everline': { color: '#44A436', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 3쪽 용인에버, RGB 68/164/54' },
  'incheon-metro-2': { color: '#F4A462', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 3쪽 인천 2, RGB 244/164/98' },
  'gimpo-goldline': { color: '#957326', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 3쪽 김포골드, RGB 149/115/38' },
  'korail-gyeongchun': { color: '#007A62', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 3쪽 경춘, RGB 0/122/98' },
  'korail-gyeonggang': { color: '#0B318F', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 3쪽 경강, RGB 11/49/143' },
  'korail-seohae': { color: '#5EAC41', source: SEOUL_LINE_COLORS_PDF, sourceNote: '서울시 노선색 3쪽 서해, RGB 94/172/65' },
  'daejeon-metro-1': { color: '#0BA13B', source: DAEJEON_TRANSIT_CI, sourceNote: '대전교통공사 CI 녹색(Pantone 7481 C, CMYK 85/0/100/0) 준용(추정). 노선색 지정 원문 미확인', inferred: true },
  'incheon-airport-maglev': { color: '#FFAE43', source: INCHEON_AIRPORT_MAGLEV_MAP, sourceNote: '인천공항 공식 자기부상열차 안내 페이지의 노선 선색, RGB 255/174/67' },
  'gwangju-metro-1': { color: '#009088', source: GWANGJU_TRANSIT_MAP, sourceNote: '광주교통공사 사이버스테이션 1호선 노선도 색, RGB 0/144/136' },
  'daegu-metro-1': { color: '#FF1658', source: DAEGU_TRANSIT_MAP, sourceNote: '대구교통공사 공식 노선도 1호선 색, RGB 255/22/88' },
  'daegu-metro-2': { color: '#01B695', source: DAEGU_TRANSIT_MAP, sourceNote: '대구교통공사 공식 노선도 2호선 색, RGB 1/182/149' },
  'daegu-metro-3': { color: '#FEC100', source: DAEGU_TRANSIT_MAP, sourceNote: '대구교통공사 공식 노선도 3호선 색, RGB 254/193/0' },
  'busan-metro-1': { color: '#F39801', source: BUSAN_TRANSIT_MAP, sourceNote: '부산교통공사 1호선 노선도 색, RGB 243/152/1' },
  'busan-metro-2': { color: '#B7D45E', source: BUSAN_TRANSIT_MAP, sourceNote: '부산교통공사 2호선 노선도 색, RGB 183/212/94' },
  'busan-metro-3': { color: '#DDA62F', source: BUSAN_TRANSIT_MAP, sourceNote: '부산교통공사 3호선 노선도 색, RGB 221/166/47' },
  'busan-metro-4': { color: '#7891C7', source: BUSAN_TRANSIT_MAP, sourceNote: '부산교통공사 4호선 노선도 색, RGB 120/145/199' },
  'yangsan-line': { color: '#59C3B8', source: BUSAN_CYBER_STATION, sourceNote: '부산교통공사 사이버스테이션 노선도의 양산선 색, RGB 89/195/184' },
  'busan-gimhae-lrt': { color: '#863CB5', source: BUSAN_GIMHAE_TRANSIT_MAP, sourceNote: '부산김해경전철 운영사 노선도 색, RGB 134/60/181' },
  'korail-donghae-metro': { color: '#005BAC', source: KORAIL_GYEONGNAM_TRANSIT_MAP, sourceNote: '한국철도공사 경남권 광역철도 노선도 동해선 색, RGB 0/91/172' },
  'korail-daegyeong': { color: '#0065B3', source: KORAIL_DAEGU_TRANSIT_MAP, sourceNote: '한국철도공사 대구권 광역철도 노선도 대경선 색, RGB 0/101/179' },
  'gtx-a-north': { color: '#925F8A', source: GTX_A_ROUTE_MAP, sourceNote: 'SG레일 노선표 범례 색, RGB 146/95/138' },
  'gtx-a-suseo-dongtan': { color: '#925F8A', source: GTX_A_ROUTE_MAP, sourceNote: 'SG레일 GTX-A 노선표 범례 색, RGB 146/95/138. 북부와 남부의 연속 운행 여부와 별개인 계통 색상' },
}

/** 공식색을 확인하지 못한 노선용 중립색(운영 중은 실선, 그 외는 점선으로 구분). */
export const NEUTRAL_LINE_COLOR = { operating: '#9AA3B1', planned: '#7D8594' } as const
/** 어떤 노선에도 귀속되지 않은 OSM 물리 선로. */
/** UI 공통 색 토큰. 기준망/가상 노선 표시와 대문 아이콘도 이 값을 재사용한다. */
export const VISUAL_TOKENS = {
  virtualLine: LINE_COLORS['seoul-metro-1'].color,
  baselineLayer: LINE_COLORS['seoul-metro-1'].color,
  virtualIcon: LINE_COLORS['seoul-metro-1'].color,
  seoulMetro1: LINE_COLORS['seoul-metro-1'].color,
  seoulMetro2: LINE_COLORS['seoul-metro-2'].color,
  seoulMetro3: LINE_COLORS['seoul-metro-3'].color,
  /** 흰색 아이콘·버튼 글자를 안정적으로 읽도록 공식 노선색 계열을 어둡게 조정한 공통 표면색. */
  seoulMetro1Surface: '#004A85',
  seoulMetro2Surface: '#007D35',
  seoulMetro3Surface: '#B94F00',
  unassignedTrack: '#6B7280',
} as const
export const UNASSIGNED_TRACK_COLOR = VISUAL_TOKENS.unassignedTrack
/** 사용자가 그린 가상 노선의 미지정 기본색. 사용자가 고른 색이 있으면 그 색을 우선한다. */
export const VIRTUAL_LINE_COLOR = VISUAL_TOKENS.virtualLine

export function lineColor(line: Pick<RailLine, 'id' | 'status'>): string {
  return LINE_COLORS[line.id]?.color ?? (line.status === 'operating' ? NEUTRAL_LINE_COLOR.operating : NEUTRAL_LINE_COLOR.planned)
}

/** 출처 문서가 해당 노선을 직접 지정한 공식색인지(준용·추정 색은 false). */
export function isOfficialColor(lineId: string): boolean {
  return Object.prototype.hasOwnProperty.call(LINE_COLORS, lineId) && !LINE_COLORS[lineId].inferred
}
