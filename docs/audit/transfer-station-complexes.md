# 공식 환승역 시설 ID 대조 (#92)

확인일: 2026-10-04. 이 표는 노선도 환승 배지의 누락을 보완하기 위한 동일 환승역 시설 대조입니다. 원장·저장 연결 ID·선로의 물리 접속을 바꾸거나 환승통로 길이·요금·운행 빈도를 인증하지 않습니다.

## 근거와 확인 범위

- 기관: 한국철도공사. [공식 광역철도시간표·노선도 안내](https://info.korail.com/info/contents.do?key=2950), [수도권 광역전철노선도 PDF](https://info.korail.com/downloadContentsFile.do?fileNo=1605&key=2950).
- 열람 원본: 1,746,845바이트, SHA256 `625ea7c69fb91f27a50441d1b12c3c180da99ce642ad8856e8d0534472538c2b`.
- PDF 제목 `1. 수도권 액자형 노선도-수정`, 생성 메타데이터 2026-08-06, 수정 메타데이터 2026-08-07. 메타데이터 날짜는 모든 시설의 개통·수록 기준일을 인증하는 날짜가 아닙니다.
- 공식 그림의 환승역 범례와 동일 역에 이어진 운행계통 표시를 열람해 아래 119개 그룹을 확인했습니다. 겹쳐 운행하는 경춘·경의중앙·서해·수인분당 구간도 동일 정차역의 노선 표기를 확인했습니다. 그림의 선이 교차한다는 이유만으로 등록하지 않습니다.
- 제품 코드에는 역명 정규화·거리 임계값·좌표 비교가 없습니다. 확인한 그룹에 속하는 **기존 시설 ID를 리터럴로 등록**하고, 로드된 해당 ID의 `lineIds`만 합집합해 중복을 제거합니다. 다른 시설이 미로드이면 그 시설의 노선을 임의 생성하지 않습니다.
- 원본 지도 그림은 저장소·PNG에 복제하지 않습니다. 운영기관 도면의 사실 확인과 시설 ID 대조표만 기록합니다.

## 대조 결과

원장의 동일 이름 복수 시설 123개 그룹을 조사 대상으로 읽었습니다. 서로 다른 역명 표기도 조사했습니다. 수도권 전철 계통의 동일 환승역 119개 그룹, 아래 시설 ID를 등록합니다. 전국 일반·고속철도 시설이 겹친다는 이유만으로 이 전철 근거의 수록 범위를 넓히지 않았습니다.

| 공식 역 / 대조 명칭 | 명시 등록하는 기존 시설 ID |
| --- | --- |
| 서울역 (원장 서울/서울역) | `seoul-metro-1-150` · `seoul-metro-4-426` · `kr15041331-arex-airport-railroad-서울` · `kr15041487-korail-gyeongui-seoul-branch-서울` · `osm-gtx-a-north-12455789593` |
| 시청 | `seoul-metro-1-151` · `seoul-metro-2-201` |
| 종로3가 | `seoul-metro-1-153` · `seoul-metro-3-319` · `seoul-metro-5-2535` |
| 동대문 | `seoul-metro-1-155` · `seoul-metro-4-421` |
| 동묘앞 | `seoul-metro-1-159` · `seoul-metro-6-2638` |
| 신설동 | `seoul-metro-1-156` · `seoul-metro-2-246` · `osm-ui-sinseol-5899527462` |
| 청량리 | `seoul-metro-1-158` · `kr15041333-korail-suin-bundang-청량리` · `kr15041483-korail-gyeongchun-청량리` · `kr15041487-korail-gyeongui-jungang-main-청량리` |
| 을지로3가 | `seoul-metro-2-203` · `seoul-metro-3-320` |
| 을지로4가 | `seoul-metro-2-204` · `seoul-metro-5-2536` |
| 동대문역사문화공원 | `seoul-metro-2-205` · `seoul-metro-4-422` · `seoul-metro-5-2537` |
| 신당 | `seoul-metro-2-206` · `seoul-metro-6-2637` |
| 왕십리 | `seoul-metro-2-208` · `seoul-metro-5-2541` · `kr15041333-korail-suin-bundang-왕십리` · `kr15041487-korail-gyeongui-jungang-main-왕십리` |
| 건대입구 | `seoul-metro-2-212` · `seoul-metro-7-2729` |
| 잠실 | `seoul-metro-2-216` · `seoul-metro-8-2815` |
| 종합운동장 | `seoul-metro-2-218` · `kr15041335-seoul-metro-9-종합운동장` |
| 선릉 | `seoul-metro-2-220` · `kr15041333-korail-suin-bundang-선릉` |
| 강남 | `seoul-metro-2-222` · `kr15041337-shinbundang-강남` |
| 교대 | `seoul-metro-2-223` · `seoul-metro-3-330` |
| 사당 | `seoul-metro-2-226` · `seoul-metro-4-433` |
| 신림 | `seoul-metro-2-230` · `osm-sillim-9776586013` |
| 대림 | `seoul-metro-2-233` · `seoul-metro-7-2746` |
| 신도림 | `seoul-metro-2-234` · `kr15041300-seoul-metro-1-신도림` |
| 영등포구청 | `seoul-metro-2-236` · `seoul-metro-5-2524` |
| 당산 | `seoul-metro-2-237` · `kr15041335-seoul-metro-9-당산` |
| 합정 | `seoul-metro-2-238` · `seoul-metro-6-2624` |
| 홍대입구 | `seoul-metro-2-239` · `kr15041331-arex-airport-railroad-홍대입구` · `kr15041487-korail-gyeongui-jungang-main-홍대입구` |
| 충정로 | `seoul-metro-2-243` · `seoul-metro-5-2532` |
| 까치산 | `seoul-metro-2-200` · `seoul-metro-5-2519` |
| 연신내 | `seoul-metro-3-311` · `seoul-metro-6-2616` · `osm-gtx-a-north-12455789591` |
| 불광 | `seoul-metro-3-312` · `seoul-metro-6-2613` |
| 충무로 | `seoul-metro-3-321` · `seoul-metro-4-423` |
| 약수 | `seoul-metro-3-323` · `seoul-metro-6-2635` |
| 옥수 | `seoul-metro-3-325` · `kr15041487-korail-gyeongui-jungang-main-옥수` |
| 신사 | `seoul-metro-3-327` · `kr15041337-shinbundang-신사` |
| 고속터미널 | `seoul-metro-3-329` · `seoul-metro-7-2736` · `kr15041335-seoul-metro-9-고속터미널` |
| 양재 | `seoul-metro-3-332` · `kr15041337-shinbundang-양재` |
| 도곡 | `seoul-metro-3-334` · `kr15041333-korail-suin-bundang-도곡` |
| 수서 | `seoul-metro-3-339` · `kr15041333-korail-suin-bundang-수서` · `osm-gtx-a-suseo-dongtan-11778011712` |
| 가락시장 | `seoul-metro-3-340` · `seoul-metro-8-2818` |
| 오금 | `seoul-metro-3-342` · `seoul-metro-5-2558` |
| 노원 | `seoul-metro-4-411` · `seoul-metro-7-2715` |
| 창동 | `seoul-metro-4-412` · `kr15041300-seoul-metro-1-창동` |
| 성신여대입구 | `seoul-metro-4-418` · `osm-ui-sinseol-5754623761` |
| 삼각지 | `seoul-metro-4-428` · `seoul-metro-6-2630` |
| 이촌 | `seoul-metro-4-430` · `kr15041487-korail-gyeongui-jungang-main-이촌` |
| 동작 | `seoul-metro-4-431` · `kr15041335-seoul-metro-9-동작` |
| 총신대입구·이수 | `seoul-metro-4-432` · `seoul-metro-7-2738` |
| 김포공항 | `seoul-metro-5-2513` · `kr15041335-seoul-metro-9-김포공항` · `kr15041331-arex-airport-railroad-김포공항` · `osm-gimpo-goldline-5340642347` · `osm-korail-seohae-11015793555` |
| 신길 | `seoul-metro-5-2526` · `kr15041300-seoul-metro-1-신길` |
| 여의도 | `seoul-metro-5-2527` · `kr15041335-seoul-metro-9-여의도` |
| 공덕 | `seoul-metro-5-2530` · `seoul-metro-6-2628` · `kr15041331-arex-airport-railroad-공덕` · `kr15041487-korail-gyeongui-jungang-main-공덕` |
| 청구 | `seoul-metro-5-2538` · `seoul-metro-6-2636` |
| 군자 | `seoul-metro-5-2545` · `seoul-metro-7-2727` |
| 천호 | `seoul-metro-5-2548` · `seoul-metro-8-2812` |
| 올림픽공원 | `seoul-metro-5-2556` · `kr15041335-seoul-metro-9-올림픽공원` |
| 디지털미디어시티 | `seoul-metro-6-2620` · `kr15041331-arex-airport-railroad-디지털미디어시티` · `kr15041487-korail-gyeongui-jungang-main-디지털미디어시티` |
| 효창공원앞 | `seoul-metro-6-2629` · `kr15041487-korail-gyeongui-jungang-main-효창공원앞` |
| 보문 | `seoul-metro-6-2640` · `osm-ui-sinseol-287323400` |
| 석계 | `seoul-metro-6-2646` · `kr15041300-seoul-metro-1-석계` |
| 태릉입구 | `seoul-metro-6-2647` · `seoul-metro-7-2719` |
| 신내 | `seoul-metro-6-2649` · `kr15041483-korail-gyeongchun-신내` |
| 도봉산 | `seoul-metro-7-2712` · `kr15041300-seoul-metro-1-도봉산` |
| 상봉 | `seoul-metro-7-2722` · `kr15041483-korail-gyeongchun-상봉` · `kr15041487-korail-gyeongui-jungang-main-상봉` |
| 강남구청 | `seoul-metro-7-2732` · `kr15041333-korail-suin-bundang-강남구청` |
| 논현 | `seoul-metro-7-2734` · `kr15041337-shinbundang-논현` |
| 보라매 | `seoul-metro-7-2744` · `osm-sillim-9776589245` |
| 가산디지털단지 | `seoul-metro-7-2748` · `kr15041300-seoul-metro-1-가산디지털단지` |
| 온수 | `seoul-metro-7-2752` · `kr15041300-seoul-metro-1-온수` |
| 석촌 | `seoul-metro-8-2816` · `kr15041335-seoul-metro-9-석촌` |
| 복정 (원장 복정/복정(동서울대학)) | `seoul-metro-8-2821` · `kr15041333-korail-suin-bundang-복정` |
| 모란 | `seoul-metro-8-2827` · `kr15041333-korail-suin-bundang-모란` |
| 계양 | `kr15083751-incheon-metro-1-계양` · `kr15041331-arex-airport-railroad-계양` |
| 부평구청 | `kr15083751-incheon-metro-1-부평구청` · `kr15083751-seoul-metro-7-부평구청` |
| 부평 | `kr15083751-incheon-metro-1-부평` · `kr15041300-seoul-metro-1-부평` |
| 인천시청 | `kr15083751-incheon-metro-1-인천시청` · `kr15083751-incheon-metro-2-인천시청` |
| 원인재 | `kr15083751-incheon-metro-1-원인재` · `kr15041333-korail-suin-bundang-원인재` |
| 검암 | `kr15083751-incheon-metro-2-검암` · `kr15041331-arex-airport-railroad-검암` |
| 석남 | `kr15083751-incheon-metro-2-석남` · `kr15083751-seoul-metro-7-석남` |
| 주안 | `kr15083751-incheon-metro-2-주안` · `kr15041300-seoul-metro-1-주안` |
| 부천종합운동장 | `kr15083751-seoul-metro-7-부천종합운동장` · `osm-korail-seohae-8239424020` |
| 광운대 | `kr15041300-seoul-metro-1-광운대` · `kr15041483-korail-gyeongchun-광운대` |
| 금정 | `kr15041300-seoul-metro-1-금정` · `kr15041303-seoul-metro-4-금정` |
| 노량진 | `kr15041300-seoul-metro-1-노량진` · `kr15041335-seoul-metro-9-노량진` |
| 대방 | `kr15041300-seoul-metro-1-대방` · `osm-sillim-9776620262` |
| 소사 | `kr15041300-seoul-metro-1-소사` · `osm-korail-seohae-5900500322` |
| 수원 | `kr15041300-seoul-metro-1-수원` · `kr15041333-korail-suin-bundang-수원` |
| 용산 | `kr15041300-seoul-metro-1-용산` · `kr15041487-korail-gyeongui-jungang-main-용산` |
| 인천 | `kr15041300-seoul-metro-1-인천` · `kr15041333-korail-suin-bundang-인천` |
| 회기 | `kr15041300-seoul-metro-1-회기` · `kr15041483-korail-gyeongchun-회기` · `kr15041487-korail-gyeongui-jungang-main-회기` |
| 회룡 | `kr15041300-seoul-metro-1-회룡` · `kr15041325-uijeongbu-lrt-회룡` |
| 대곡 | `kr15041302-seoul-metro-3-대곡` · `kr15041487-korail-gyeongui-jungang-main-대곡` · `osm-gtx-a-north-12455789587` · `osm-korail-seohae-5891336916` |
| 고잔 | `kr15041303-seoul-metro-4-고잔` · `kr15041333-korail-suin-bundang-고잔` |
| 신길온천 | `kr15041303-seoul-metro-4-신길온천` · `kr15041333-korail-suin-bundang-신길온천` |
| 안산 | `kr15041303-seoul-metro-4-안산` · `kr15041333-korail-suin-bundang-안산` |
| 오이도 | `kr15041303-seoul-metro-4-오이도` · `kr15041333-korail-suin-bundang-오이도` |
| 정왕 | `kr15041303-seoul-metro-4-정왕` · `kr15041333-korail-suin-bundang-정왕` |
| 중앙 | `kr15041303-seoul-metro-4-중앙` · `kr15041333-korail-suin-bundang-중앙` |
| 초지 | `kr15041303-seoul-metro-4-초지` · `kr15041333-korail-suin-bundang-초지` · `osm-korail-seohae-355173121` |
| 한대앞 | `kr15041303-seoul-metro-4-한대앞` · `kr15041333-korail-suin-bundang-한대앞` |
| 구리 | `kr15041334-seoul-metro-8-구리` · `kr15041487-korail-gyeongui-jungang-main-구리` |
| 별내 | `kr15041334-seoul-metro-8-별내` · `kr15041483-korail-gyeongchun-별내` |
| 마곡나루 | `kr15041335-seoul-metro-9-마곡나루` · `kr15041331-arex-airport-railroad-마곡나루` |
| 샛강 | `kr15041335-seoul-metro-9-샛강` · `osm-sillim-9776620271` |
| 선정릉 | `kr15041335-seoul-metro-9-선정릉` · `kr15041333-korail-suin-bundang-선정릉` |
| 신논현 | `kr15041335-seoul-metro-9-신논현` · `kr15041337-shinbundang-신논현` |
| 이매 | `kr15041333-korail-suin-bundang-이매` · `kr15041486-korail-gyeonggang-이매` |
| 정자 | `kr15041333-korail-suin-bundang-정자` · `kr15041337-shinbundang-정자` |
| 미금 | `kr15041333-korail-suin-bundang-미금` · `kr15041337-shinbundang-미금` |
| 구성 | `kr15041333-korail-suin-bundang-구성` · `osm-gtx-a-suseo-dongtan-11731222372` |
| 기흥 | `kr15041333-korail-suin-bundang-기흥` · `kr15041326-yongin-everline-기흥` |
| 판교 | `kr15041337-shinbundang-판교` · `kr15041486-korail-gyeonggang-판교` |
| 중랑 | `kr15041483-korail-gyeongchun-중랑` · `kr15041487-korail-gyeongui-jungang-main-중랑` |
| 망우 | `kr15041483-korail-gyeongchun-망우` · `kr15041487-korail-gyeongui-jungang-main-망우` |
| 성남 | `kr15041486-korail-gyeonggang-성남` · `osm-gtx-a-suseo-dongtan-10787176950` |
| 일산 | `kr15041487-korail-gyeongui-jungang-main-일산` · `osm-korail-seohae-5891337061` |
| 풍산 | `kr15041487-korail-gyeongui-jungang-main-풍산` · `osm-korail-seohae-5891337012` |
| 백마 | `kr15041487-korail-gyeongui-jungang-main-백마` · `osm-korail-seohae-5891336974` |
| 곡산 | `kr15041487-korail-gyeongui-jungang-main-곡산` · `osm-korail-seohae-5891336948` |
| 능곡 | `kr15041487-korail-gyeongui-jungang-main-능곡` · `osm-korail-seohae-8334213104` |

## 비환승 동명과 미등록 범위

- **이미 단일 ID에 여러 노선이 검증된 역:** 부발(경강·중부내륙), 충주(충북·중부내륙), 홍성(장항·서해 시설선)의 원장 `lineIds`는 기존대로 보존·표시합니다. 이들 세 역은 분리 ID 병합 목록에 넣을 필요가 없으며 별도 회귀 테스트로 확인합니다.
- **병합하지 않는 다른 역:** 2호선 신촌과 경의선 신촌(지상), 5호선 양평과 경의중앙선 양평. 서울·대전의 시청·신흥·용문·월드컵경기장도 서로 다른 역입니다. 등록된 서울 시청 그룹에 대전 시청 ID를 넣지 않습니다.
- **이명 보완:** 서울/서울역, 복정/복정(동서울대학), 동작/동작(현충원), 별내/별내(삼육대학교), 선정릉, 양재, 올림픽공원, 이매 등 부역명·표기 차이가 있는 시설을 공식 동일역으로 대조했습니다. 원장 역명은 변경하지 않습니다. 원장의 7호선 총신대입구 ID는 공식 도면의 이수 시설에 대응하며 4호선과 동일 환승역입니다.
- **시설 노선은 별도 근거 대기:** 대곡·의정부의 교외선, 경부·장항·중앙 등의 일반철도 시설 ID(천안·아산·수원·영등포·안양·서정리·성환·평택·오산·온양온천·덕소·양평·용문·지평), 대전·오송·조치원 일반/고속 시설을 위 수도권 전철 PDF만으로 추가 병합하지 않습니다. 이미 한 원장 역의 `lineIds`에 검증되어 들어 있는 소속은 그대로 표시합니다.
- **신규·계획 환승은 자동 추가하지 않음:** 원장에 없는 역 ID나 추후 개통·통로 신설은 새 공식 근거와 명시 ID 등록이 필요합니다. 이 표는 전국 모든 환승역의 수록 완료 인증이 아닙니다.

## 회귀 확인

119개 그룹의 모든 등록 ID에서 동일 노선 합집합을 얻는지, 중복 등록 ID·현재 원장에 없는 ID가 없는지, 저장 ID와 원장을 바꾸지 않는지 검사합니다. 서울역 5계통·왕십리/청량리/공덕 4계통·김포공항 5계통·복정 이명 및 신촌·양평·타지역 동명의 비병합을 별도로 확인합니다. 실제 노선도 배지의 배치·둥근 표시·PNG 출력은 별도 렌더링 테스트로 검증합니다.
