import type { BaselineStation } from '../types'

/**
 * 코레일 공식 수도권 광역전철노선도의 동일 환승역 표시를 확인한 시설 ID만 등록한다.
 * https://info.korail.com/info/contents.do?key=2950
 * 원본 PDF: https://info.korail.com/downloadContentsFile.do?fileNo=1605&key=2950
 * PDF 수정 메타데이터: 2026-08-07. 기준망 역명·좌표로 자동 병합하지 않는다.
 * 확인 범위·이명·미등록 시설·SHA256: docs/audit/transfer-station-complexes.md
 */
export const STATION_COMPLEXES: readonly (readonly string[])[] = [
  // 서울역 (원장 서울/서울역)
  ['seoul-metro-1-150', 'seoul-metro-4-426', 'kr15041331-arex-airport-railroad-서울', 'kr15041487-korail-gyeongui-seoul-branch-서울', 'osm-gtx-a-north-12455789593'],
  // 시청
  ['seoul-metro-1-151', 'seoul-metro-2-201'],
  // 종로3가
  ['seoul-metro-1-153', 'seoul-metro-3-319', 'seoul-metro-5-2535'],
  // 동대문
  ['seoul-metro-1-155', 'seoul-metro-4-421'],
  // 동묘앞
  ['seoul-metro-1-159', 'seoul-metro-6-2638'],
  // 신설동
  ['seoul-metro-1-156', 'seoul-metro-2-246', 'osm-ui-sinseol-5899527462'],
  // 청량리
  ['seoul-metro-1-158', 'kr15041333-korail-suin-bundang-청량리', 'kr15041483-korail-gyeongchun-청량리', 'kr15041487-korail-gyeongui-jungang-main-청량리'],
  // 을지로3가
  ['seoul-metro-2-203', 'seoul-metro-3-320'],
  // 을지로4가
  ['seoul-metro-2-204', 'seoul-metro-5-2536'],
  // 동대문역사문화공원
  ['seoul-metro-2-205', 'seoul-metro-4-422', 'seoul-metro-5-2537'],
  // 신당
  ['seoul-metro-2-206', 'seoul-metro-6-2637'],
  // 왕십리
  ['seoul-metro-2-208', 'seoul-metro-5-2541', 'kr15041333-korail-suin-bundang-왕십리', 'kr15041487-korail-gyeongui-jungang-main-왕십리'],
  // 건대입구
  ['seoul-metro-2-212', 'seoul-metro-7-2729'],
  // 잠실
  ['seoul-metro-2-216', 'seoul-metro-8-2815'],
  // 종합운동장
  ['seoul-metro-2-218', 'kr15041335-seoul-metro-9-종합운동장'],
  // 선릉
  ['seoul-metro-2-220', 'kr15041333-korail-suin-bundang-선릉'],
  // 강남
  ['seoul-metro-2-222', 'kr15041337-shinbundang-강남'],
  // 교대
  ['seoul-metro-2-223', 'seoul-metro-3-330'],
  // 사당
  ['seoul-metro-2-226', 'seoul-metro-4-433'],
  // 신림
  ['seoul-metro-2-230', 'osm-sillim-9776586013'],
  // 대림
  ['seoul-metro-2-233', 'seoul-metro-7-2746'],
  // 신도림
  ['seoul-metro-2-234', 'kr15041300-seoul-metro-1-신도림'],
  // 영등포구청
  ['seoul-metro-2-236', 'seoul-metro-5-2524'],
  // 당산
  ['seoul-metro-2-237', 'kr15041335-seoul-metro-9-당산'],
  // 합정
  ['seoul-metro-2-238', 'seoul-metro-6-2624'],
  // 홍대입구
  ['seoul-metro-2-239', 'kr15041331-arex-airport-railroad-홍대입구', 'kr15041487-korail-gyeongui-jungang-main-홍대입구'],
  // 충정로
  ['seoul-metro-2-243', 'seoul-metro-5-2532'],
  // 까치산
  ['seoul-metro-2-200', 'seoul-metro-5-2519'],
  // 연신내
  ['seoul-metro-3-311', 'seoul-metro-6-2616', 'osm-gtx-a-north-12455789591'],
  // 불광
  ['seoul-metro-3-312', 'seoul-metro-6-2613'],
  // 충무로
  ['seoul-metro-3-321', 'seoul-metro-4-423'],
  // 약수
  ['seoul-metro-3-323', 'seoul-metro-6-2635'],
  // 옥수
  ['seoul-metro-3-325', 'kr15041487-korail-gyeongui-jungang-main-옥수'],
  // 신사
  ['seoul-metro-3-327', 'kr15041337-shinbundang-신사'],
  // 고속터미널
  ['seoul-metro-3-329', 'seoul-metro-7-2736', 'kr15041335-seoul-metro-9-고속터미널'],
  // 양재
  ['seoul-metro-3-332', 'kr15041337-shinbundang-양재'],
  // 도곡
  ['seoul-metro-3-334', 'kr15041333-korail-suin-bundang-도곡'],
  // 수서
  ['seoul-metro-3-339', 'kr15041333-korail-suin-bundang-수서', 'osm-gtx-a-suseo-dongtan-11778011712'],
  // 가락시장
  ['seoul-metro-3-340', 'seoul-metro-8-2818'],
  // 오금
  ['seoul-metro-3-342', 'seoul-metro-5-2558'],
  // 노원
  ['seoul-metro-4-411', 'seoul-metro-7-2715'],
  // 창동
  ['seoul-metro-4-412', 'kr15041300-seoul-metro-1-창동'],
  // 성신여대입구
  ['seoul-metro-4-418', 'osm-ui-sinseol-5754623761'],
  // 삼각지
  ['seoul-metro-4-428', 'seoul-metro-6-2630'],
  // 이촌
  ['seoul-metro-4-430', 'kr15041487-korail-gyeongui-jungang-main-이촌'],
  // 동작
  ['seoul-metro-4-431', 'kr15041335-seoul-metro-9-동작'],
  // 총신대입구 (4호선 총신대입구·7호선 이수)
  ['seoul-metro-4-432', 'seoul-metro-7-2738'],
  // 김포공항
  ['seoul-metro-5-2513', 'kr15041335-seoul-metro-9-김포공항', 'kr15041331-arex-airport-railroad-김포공항', 'osm-gimpo-goldline-5340642347', 'osm-korail-seohae-11015793555'],
  // 신길
  ['seoul-metro-5-2526', 'kr15041300-seoul-metro-1-신길'],
  // 여의도
  ['seoul-metro-5-2527', 'kr15041335-seoul-metro-9-여의도'],
  // 공덕
  ['seoul-metro-5-2530', 'seoul-metro-6-2628', 'kr15041331-arex-airport-railroad-공덕', 'kr15041487-korail-gyeongui-jungang-main-공덕'],
  // 청구
  ['seoul-metro-5-2538', 'seoul-metro-6-2636'],
  // 군자
  ['seoul-metro-5-2545', 'seoul-metro-7-2727'],
  // 천호
  ['seoul-metro-5-2548', 'seoul-metro-8-2812'],
  // 올림픽공원
  ['seoul-metro-5-2556', 'kr15041335-seoul-metro-9-올림픽공원'],
  // 디지털미디어시티
  ['seoul-metro-6-2620', 'kr15041331-arex-airport-railroad-디지털미디어시티', 'kr15041487-korail-gyeongui-jungang-main-디지털미디어시티'],
  // 효창공원앞
  ['seoul-metro-6-2629', 'kr15041487-korail-gyeongui-jungang-main-효창공원앞'],
  // 보문
  ['seoul-metro-6-2640', 'osm-ui-sinseol-287323400'],
  // 석계
  ['seoul-metro-6-2646', 'kr15041300-seoul-metro-1-석계'],
  // 태릉입구
  ['seoul-metro-6-2647', 'seoul-metro-7-2719'],
  // 신내
  ['seoul-metro-6-2649', 'kr15041483-korail-gyeongchun-신내'],
  // 도봉산
  ['seoul-metro-7-2712', 'kr15041300-seoul-metro-1-도봉산'],
  // 상봉
  ['seoul-metro-7-2722', 'kr15041483-korail-gyeongchun-상봉', 'kr15041487-korail-gyeongui-jungang-main-상봉'],
  // 강남구청
  ['seoul-metro-7-2732', 'kr15041333-korail-suin-bundang-강남구청'],
  // 논현
  ['seoul-metro-7-2734', 'kr15041337-shinbundang-논현'],
  // 보라매
  ['seoul-metro-7-2744', 'osm-sillim-9776589245'],
  // 가산디지털단지
  ['seoul-metro-7-2748', 'kr15041300-seoul-metro-1-가산디지털단지'],
  // 온수
  ['seoul-metro-7-2752', 'kr15041300-seoul-metro-1-온수'],
  // 석촌
  ['seoul-metro-8-2816', 'kr15041335-seoul-metro-9-석촌'],
  // 복정
  ['seoul-metro-8-2821', 'kr15041333-korail-suin-bundang-복정'],
  // 모란
  ['seoul-metro-8-2827', 'kr15041333-korail-suin-bundang-모란'],
  // 계양
  ['kr15083751-incheon-metro-1-계양', 'kr15041331-arex-airport-railroad-계양'],
  // 부평구청
  ['kr15083751-incheon-metro-1-부평구청', 'kr15083751-seoul-metro-7-부평구청'],
  // 부평
  ['kr15083751-incheon-metro-1-부평', 'kr15041300-seoul-metro-1-부평'],
  // 인천시청
  ['kr15083751-incheon-metro-1-인천시청', 'kr15083751-incheon-metro-2-인천시청'],
  // 원인재
  ['kr15083751-incheon-metro-1-원인재', 'kr15041333-korail-suin-bundang-원인재'],
  // 검암
  ['kr15083751-incheon-metro-2-검암', 'kr15041331-arex-airport-railroad-검암'],
  // 석남
  ['kr15083751-incheon-metro-2-석남', 'kr15083751-seoul-metro-7-석남'],
  // 주안
  ['kr15083751-incheon-metro-2-주안', 'kr15041300-seoul-metro-1-주안'],
  // 부천종합운동장
  ['kr15083751-seoul-metro-7-부천종합운동장', 'osm-korail-seohae-8239424020'],
  // 광운대
  ['kr15041300-seoul-metro-1-광운대', 'kr15041483-korail-gyeongchun-광운대'],
  // 금정
  ['kr15041300-seoul-metro-1-금정', 'kr15041303-seoul-metro-4-금정'],
  // 노량진
  ['kr15041300-seoul-metro-1-노량진', 'kr15041335-seoul-metro-9-노량진'],
  // 대방
  ['kr15041300-seoul-metro-1-대방', 'osm-sillim-9776620262'],
  // 소사
  ['kr15041300-seoul-metro-1-소사', 'osm-korail-seohae-5900500322'],
  // 수원
  ['kr15041300-seoul-metro-1-수원', 'kr15041333-korail-suin-bundang-수원'],
  // 용산
  ['kr15041300-seoul-metro-1-용산', 'kr15041487-korail-gyeongui-jungang-main-용산'],
  // 인천
  ['kr15041300-seoul-metro-1-인천', 'kr15041333-korail-suin-bundang-인천'],
  // 회기
  ['kr15041300-seoul-metro-1-회기', 'kr15041483-korail-gyeongchun-회기', 'kr15041487-korail-gyeongui-jungang-main-회기'],
  // 회룡
  ['kr15041300-seoul-metro-1-회룡', 'kr15041325-uijeongbu-lrt-회룡'],
  // 대곡
  ['kr15041302-seoul-metro-3-대곡', 'kr15041487-korail-gyeongui-jungang-main-대곡', 'osm-gtx-a-north-12455789587', 'osm-korail-seohae-5891336916'],
  // 고잔
  ['kr15041303-seoul-metro-4-고잔', 'kr15041333-korail-suin-bundang-고잔'],
  // 신길온천
  ['kr15041303-seoul-metro-4-신길온천', 'kr15041333-korail-suin-bundang-신길온천'],
  // 안산
  ['kr15041303-seoul-metro-4-안산', 'kr15041333-korail-suin-bundang-안산'],
  // 오이도
  ['kr15041303-seoul-metro-4-오이도', 'kr15041333-korail-suin-bundang-오이도'],
  // 정왕
  ['kr15041303-seoul-metro-4-정왕', 'kr15041333-korail-suin-bundang-정왕'],
  // 중앙
  ['kr15041303-seoul-metro-4-중앙', 'kr15041333-korail-suin-bundang-중앙'],
  // 초지
  ['kr15041303-seoul-metro-4-초지', 'kr15041333-korail-suin-bundang-초지', 'osm-korail-seohae-355173121'],
  // 한대앞
  ['kr15041303-seoul-metro-4-한대앞', 'kr15041333-korail-suin-bundang-한대앞'],
  // 구리
  ['kr15041334-seoul-metro-8-구리', 'kr15041487-korail-gyeongui-jungang-main-구리'],
  // 별내
  ['kr15041334-seoul-metro-8-별내', 'kr15041483-korail-gyeongchun-별내'],
  // 마곡나루
  ['kr15041335-seoul-metro-9-마곡나루', 'kr15041331-arex-airport-railroad-마곡나루'],
  // 샛강
  ['kr15041335-seoul-metro-9-샛강', 'osm-sillim-9776620271'],
  // 선정릉
  ['kr15041335-seoul-metro-9-선정릉', 'kr15041333-korail-suin-bundang-선정릉'],
  // 신논현
  ['kr15041335-seoul-metro-9-신논현', 'kr15041337-shinbundang-신논현'],
  // 이매
  ['kr15041333-korail-suin-bundang-이매', 'kr15041486-korail-gyeonggang-이매'],
  // 정자
  ['kr15041333-korail-suin-bundang-정자', 'kr15041337-shinbundang-정자'],
  // 미금
  ['kr15041333-korail-suin-bundang-미금', 'kr15041337-shinbundang-미금'],
  // 구성
  ['kr15041333-korail-suin-bundang-구성', 'osm-gtx-a-suseo-dongtan-11731222372'],
  // 기흥
  ['kr15041333-korail-suin-bundang-기흥', 'kr15041326-yongin-everline-기흥'],
  // 판교
  ['kr15041337-shinbundang-판교', 'kr15041486-korail-gyeonggang-판교'],
  // 중랑
  ['kr15041483-korail-gyeongchun-중랑', 'kr15041487-korail-gyeongui-jungang-main-중랑'],
  // 망우
  ['kr15041483-korail-gyeongchun-망우', 'kr15041487-korail-gyeongui-jungang-main-망우'],
  // 성남
  ['kr15041486-korail-gyeonggang-성남', 'osm-gtx-a-suseo-dongtan-10787176950'],
  // 일산
  ['kr15041487-korail-gyeongui-jungang-main-일산', 'osm-korail-seohae-5891337061'],
  // 풍산
  ['kr15041487-korail-gyeongui-jungang-main-풍산', 'osm-korail-seohae-5891337012'],
  // 백마
  ['kr15041487-korail-gyeongui-jungang-main-백마', 'osm-korail-seohae-5891336974'],
  // 곡산
  ['kr15041487-korail-gyeongui-jungang-main-곡산', 'osm-korail-seohae-5891336948'],
  // 능곡
  ['kr15041487-korail-gyeongui-jungang-main-능곡', 'osm-korail-seohae-8334213104'],
]

/** 저장된 연결 ID와 원장을 바꾸지 않고, 로드된 동일역 시설의 노선만 합친다. */
export function stationComplexLineIds(connected: BaselineStation, stations: readonly BaselineStation[]): string[] {
  const complex = STATION_COMPLEXES.find(ids => ids.includes(connected.id))
  const members = complex ? stations.filter(station => complex.includes(station.id)) : []
  return [...new Set([...connected.lineIds, ...members.flatMap(station => station.lineIds)])]
}
