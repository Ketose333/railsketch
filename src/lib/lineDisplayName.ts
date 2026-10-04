import type { RailLine } from '../types'

/** PNG 표시용 약칭. 편집기는 원장의 정식 이름을 사용한다. */
const SHORT_NAMES: Record<string, string> = {
  'seoul-metro-1': '1호선', 'seoul-metro-2': '2호선', 'seoul-metro-3': '3호선',
  'seoul-metro-4': '4호선', 'seoul-metro-5': '5호선', 'seoul-metro-6': '6호선',
  'seoul-metro-7': '7호선', 'seoul-metro-8': '8호선', 'seoul-metro-9': '9호선',
  'korail-suin-bundang': '수인분당선',
  'korail-gyeongui-jungang-main': '경의중앙선',
  'korail-gyeongui-seoul-branch': '경의선 서울지선',
  'korail-gyeongchun': '경춘선',
  'korail-gyeonggang': '경강선',
  'korail-seohae': '서해선',
  'arex-airport-railroad': '공항철도',
  'incheon-airport-maglev': '인천공항 자기부상',
  'incheon-metro-1': '인천1호선', 'incheon-metro-2': '인천2호선',
  'yongin-everline': '용인경전철',
  'korail-ktx-gyeongbu-seoul': 'KTX 경부(서울역 출발)',
  'korail-gyeongui-line': '경의선(시설)',
  'korail-gyeongchun-line': '경춘선(시설)',
  'korail-seohae-line': '서해선(시설)',
  'korail-jungbunaeryuk-line': '중부내륙선(시설)',
  'korail-gangneung-line': '경강선(강릉선)',
  'kr-pyeongtaek-line': '평택선',
  'gtx-a-north': 'GTX-A 북부',
  'gtx-a-suseo-dongtan': 'GTX-A 남부',
  'gtx-a-seoul-south-link': 'GTX-A 서울역~수서 연결',
  'gtx-b-seoul': 'GTX-B', 'gtx-c': 'GTX-C',
  'sinansan-phase-1': '신안산선(1단계)',
  'wolgot-pangyo': '월곶~판교', 'suseo-gwangju': '수서~광주',
  'cheonan-cheongju-airport-double-track': '천안~청주공항',
  'yeoju-wonju': '여주~원주', 'indeogwon-dongtan': '인덕원~동탄',
  'incheon-ktx-link': '인천발 KTX(어천 연결선)',
  'dongbuk-line': '동북선', 'wirye-tram': '위례선(트램)',
  'seoul-metro-9-phase-4': '9호선 4단계 연장',
  'dobongsan-okjeong': '7호선 도봉산~옥정 연장',
  'okjeong-pocheon': '옥정~포천',
  'daejang-hongdae': '대장홍대선',
  'chungbuk-line-speed-up': '충북선 고속화',
  'seokmun-industrial-access': '석문산단 인입철도',
  'seoul-myeonmok': '면목선',
  'gyeongbu-hsr-gwangmyeong-pyeongtaek-2': '경부고속선 광명~평택 2복선화',
  'arex-express-upgrade': '공항철도 급행화',
  'bundang-wangsimni-cheongnyangni': '분당선 왕십리~청량리',
  'seohae-gyeongbu-hsr-link': '서해선~경부고속선 연결선',
  'pyeongtaek-bubal': '평택부발선',
  'west-gtx-janggi-bucheon': '서부권광역급행철도',
  'byeollae-extension': '별내선 연장',
  'songpa-hanam': '송파하남선',
  'wirye-gwacheon': '위례과천선', 'goyang-eunpyeong': '고양은평선',
  'wirye-samdong': '위례삼동선',
  'ilsan-line-extension': '일산선 연장',
  'bundang-line-extension': '분당선 연장',
  'shinbundang-northwest-yongsan-samsong': '신분당선 서북부 연장',
  'second-gyeongin': '제2경인선', 'singuro': '신구로선',
  'sinansan-yeouido-seoul-phase-2': '신안산선(2단계)',
  'seobu-line': '서부선',
  'seoul-net2-gangbuk-hoengdan': '강북횡단선(2차)',
  'seoul-net2-mokdong': '목동선(2차)',
  'seoul-net2-nangok': '난곡선(2차)',
  'seoul-net2-seobu-south': '서부선 남부 연장(2차)',
  'seoul-net2-sillim-north': '신림선 북부 연장(2차)',
  'seoul-line-9-phase-4-extra': '9호선 4단계 추가연장',
  'gtx-d-seoul-concept': 'GTX-D 구상',
  'gtx-e-seoul-concept': 'GTX-E 구상',
  'gtx-a-pyeongtaek-extension': 'GTX-A 평택 연장',
  'gtx-b-chuncheon-extension': 'GTX-B 춘천 연장',
  'gtx-c-dongducheon-extension': 'GTX-C 동두천 연장',
  'gtx-c-south-extension': 'GTX-C 남부 연장',
  'seoul-net3-gangbuk-hoengdan': '강북횡단선(3차)',
  'seoul-net3-nangok': '난곡선(3차)',
  'seoul-net3-seonam': '서남선(3차)',
  'seoul-net3-seobu-south': '서부선 남부 연장(3차)',
  'seoul-net3-sillim-north': '신림선 북부 연장(3차)',
}

export function lineDisplayName(line: Pick<RailLine, 'id' | 'name'>): string {
  return line.name
}

/** 전국 원장의 선택 메타데이터. legacy 파일에는 이 필드를 추가하지 않는다. */
export type NamedLine = Pick<RailLine, 'id' | 'name'> & { regionId?: string; regionName?: string; number?: string | number; serviceId?: string; kind?: string }

function numberedService(line: NamedLine): { number: string; region: string; regionName: string } | null {
  if (line.kind && line.kind !== 'service') return null
  const known = /^seoul-metro-([1-9])$/.exec(line.id)
  const incheon = /^incheon-metro-([12])$/.exec(line.id)
  const number = line.number === undefined ? known?.[1] ?? incheon?.[1] : String(line.number)
  const region = line.regionId ?? (known ? 'capital-area' : incheon ? 'incheon' : undefined)
  const regionName = line.regionName ?? (known ? '수도권' : incheon ? '인천' : undefined)
  if (!number || !/^\d+$/.test(number) || !region || !regionName) return null
  return { number, region, regionName }
}

/** 실제 PNG에 포함된 서비스만 비교한다. 다른 지역의 같은 번호가 함께 있으면 지역명도 쓴다. */
export function schematicLineDisplayName(line: NamedLine, exportedServices: readonly NamedLine[] = [line]): string {
  const numbered = numberedService(line)
  if (numbered) {
    const collision = exportedServices.some(other => {
      if (other.id === line.id || (line.serviceId && other.serviceId === line.serviceId)) return false
      const candidate = numberedService(other)
      return candidate?.number === numbered.number && candidate.region !== numbered.region
    })
    return `${collision ? numbered.regionName + ' ' : ''}${numbered.number}호선`
  }
  return Object.prototype.hasOwnProperty.call(SHORT_NAMES, line.id) ? SHORT_NAMES[line.id] : line.name
}
