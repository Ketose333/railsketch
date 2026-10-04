import { describe, expect, it } from 'vitest'
import { lineDisplayName, schematicLineDisplayName } from './lineDisplayName'
import lines from '../../public/data/rail-lines.json'

describe('short line display names (#79)', () => {
  it('uses formal names in the editor and preserves metadata and names', () => {
    for (const line of lines) expect(lineDisplayName(line)).toBe(line.name)
  })

  it('disambiguates numbered services only within the actual PNG output', () => {
    const capital = { id: 'seoul-metro-1', name: '수도권 전철 1호선', regionId: 'capital-area', regionName: '수도권', number: '1', kind: 'service' }
    const daejeon = { id: 'daejeon-line-1', name: '대전 도시철도 1호선', regionId: 'daejeon', regionName: '대전', number: '1', kind: 'service' }
    const facility = { ...daejeon, id: 'track-1', kind: 'infrastructure', name: '대전 1호선 시설' }
    expect(schematicLineDisplayName(capital, [capital])).toBe('1호선')
    expect(schematicLineDisplayName(capital, [capital, daejeon])).toBe('수도권 1호선')
    expect(schematicLineDisplayName(daejeon, [capital, daejeon])).toBe('대전 1호선')
    expect(schematicLineDisplayName(capital, [capital, facility])).toBe('1호선')
    const section = { ...daejeon, serviceId: 'same-service' }
    expect(schematicLineDisplayName({ ...capital, serviceId: 'same-service' }, [section])).toBe('1호선')
    expect(schematicLineDisplayName(facility, [capital, facility])).toBe(facility.name)
    expect(schematicLineDisplayName({ ...daejeon, regionName: undefined })).toBe(daejeon.name)
  })
  it.each([
    ['korail-gyeonggang', '경강선'], ['korail-gyeongui-jungang-main', '경의중앙선'],
    ['korail-gyeongui-seoul-branch', '경의선 서울지선'], ['arex-airport-railroad', '공항철도'],
    ['korail-suin-bundang', '수인분당선'], ['seoul-metro-1', '1호선'],
    ['seoul-net2-gangbuk-hoengdan', '강북횡단선(2차)'], ['seoul-net3-gangbuk-hoengdan', '강북횡단선(3차)'],
    ['gtx-c-south-extension', 'GTX-C 남부 연장'],
  ])('uses the known ID %s without changing its original name', (id, expected) => {
    const line = lines.find(line => line.id === id)!
    const before = structuredClone(line)
    expect(schematicLineDisplayName(line)).toBe(expected)
    expect(line).toEqual(before)
  })

  it('keeps facilities, branches, stages and GTX sections distinct', () => {
    // 명칭 규칙은 정식 계통과 시설의 고정 fixture로 검증한다. 사업 목록의 존치 여부는 자료 감사의 책임이다.
    const groups = [
      [
        { id: 'korail-gyeongui-jungang-main', name: '경의·중앙선 (문산~용문·지평)' },
        { id: 'korail-gyeongui-seoul-branch', name: '경의선 서울역 지선 (서울역~문산)' },
        { id: 'korail-gyeongui-line', name: '경의선' },
      ],
      [{ id: 'korail-gyeongchun', name: '수도권 전철 경춘선' }, { id: 'korail-gyeongchun-line', name: '경춘선' }],
      [{ id: 'korail-seohae', name: '수도권 전철 서해선 (일산~원시)' }, { id: 'korail-seohae-line', name: '서해선 (시설)' }],
      [{ id: 'korail-gyeonggang', name: '수도권 전철 경강선 (판교~여주)' }, { id: 'korail-gangneung-line', name: '경강선 (강릉선·원주~강릉)' }],
      [{ id: 'seoul-metro-9', name: '서울 지하철 9호선' }, { id: 'seoul-metro-9-phase-4', name: '9호선 4단계 연장 (중앙보훈병원~고덕강일)' }],
      [{ id: 'gtx-a-north', name: 'GTX-A 운정중앙~서울역' }, { id: 'gtx-a-suseo-dongtan', name: 'GTX-A 수서~동탄' }],
    ]
    for (const group of groups) expect(new Set(group.map(line => schematicLineDisplayName(line))).size).toBe(group.length)
  })

  it('preserves unknown full names including qualifiers and prototype-looking IDs', () => {
    const name = '검토 중인 아주 긴 가상 실노선 이름(서울역 지선 및 4차 연장 시설)'.repeat(5)
    for (const id of ['unknown-branch', 'toString', '__proto__']) {
      expect(lineDisplayName({ id, name })).toBe(name)
      expect(schematicLineDisplayName({ id, name })).toBe(name)
    }
  })
})
