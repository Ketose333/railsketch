# 공식 역 좌표와 OSM 출처 시설 대조

- 대조 규칙: `same normalized station name and exact baseline lineId; parenthetical labels, spaces, and trailing 역 are normalized`
- OSM 출처 기준역: 397개
- 같은 노선·정규화 역명 공식 후보: 5개 역, 원천 행 7개
- 같은 노선·역명 후보 없음: 392개
- 후보 좌표 유효 5개, 누락 0개, 범위 오류 0개
- 유효 후보의 현 OSM 표시점 거리: 300m 이내 2개, 300m 초과 3개 (후보 거리 통계이며 자동 채택 기준 아님)
- 저장된 좌표 이상 14건: 공식 원천 행 검증 14건, 정정 원천 행 검증 4건

## 같은 노선·역명 공식 후보

| 역 | 노선 | 공식 원천 후보 | 공식 좌표 | OSM 좌표와 거리 | 검토 상태 |
| --- | --- | --- | --- | ---: | --- |
| 한국항공대 | `korail-gyeongui-jungang-main` | [15041487](https://www.data.go.kr/data/15041487/fileData.do) `[126.832503, 37.637837]` | `[126.867759, 37.603232]` | 4945m | `official_candidate_coordinate_available` |
| 검암 | `incheon-metro-2` | [15083751](https://www.data.go.kr/data/15083751/fileData.do) `[126.671221, 37.568611]` | `[126.675699, 37.56852]` | 395m | `official_candidate_coordinate_available` |
| 춘의 | `seoul-metro-7` | [15041306](https://www.data.go.kr/data/15041306/fileData.do) `[126.787069, 37.50365]`<br>[15083751](https://www.data.go.kr/data/15083751/fileData.do) `[126.703493, 37.508662]` | `[126.787177, 37.503744]` | 14m | `official_candidate_coordinate_available` |
| 감곡장호원 | `korail-jungbunaeryuk-line` | [15127532](https://www.data.go.kr/data/15127532/fileData.do) `[127.3803, 37.0727]` | `[127.63562, 37.127043]` | 23436m | `official_candidate_coordinate_available` |
| 발산 | `seoul-metro-5` | [15041304](https://www.data.go.kr/data/15041304/fileData.do) `[126.837633, 37.558692]`<br>[15099316](https://www.data.go.kr/data/15099316/fileData.do) `[126.82693, 37.562182]` | `[126.837513, 37.558457]` | 28m | `official_candidate_coordinate_available` |

## 저장된 좌표 이상 검증

| 역 | 노선 | 공식 좌표 상태 | 기존 처리 | 원천 행 확인 |
| --- | --- | --- | --- | --- |
| 서대전역 | `korail-honam-line` | `valid` | official dataset 15127532 | 원천 일치; 정정 원천 일치 |
| 잠실새내 | `seoul-metro-2` | `valid` | official dataset 15041301 | 원천 일치; 정정 원천 일치 |
| 신답 | `seoul-metro-2` | `valid` | official dataset 15041301 | 원천 일치; 정정 원천 일치 |
| 용답 | `seoul-metro-2` | `valid` | official dataset 15041301 | 원천 일치; 정정 원천 일치 |
| 발산 | `seoul-metro-5` | `valid` | OSM node 1790506663 | 원천 일치 |
| 검암 | `incheon-metro-2` | `valid` | OSM node 9687738114 | 원천 일치 |
| 춘의 | `seoul-metro-7` | `valid` | OSM node 6050655850 | 원천 일치 |
| 한국항공대 | `korail-gyeongui-jungang-main` | `valid` | OSM node 5891334845 | 원천 일치 |
| 삼탄역 | `korail-chungbuk-line` | `valid` | coordinate:null | 원천 일치 |
| 지평역 | `korail-jungang-line` | `valid` | coordinate:null | 원천 일치 |
| 횡천역 | `korail-gyeongjeon-line` | `valid` | coordinate:null | 원천 일치 |
| 쌍용역 | `korail-taebaek-line` | `valid` | coordinate:null | 원천 일치 |
| 영월역 | `korail-taebaek-line` | `valid` | coordinate:null | 원천 일치 |
| 감곡장호원 | `korail-jungbunaeryuk-line` | `valid` | OSM node 9104562711 | 원천 일치 |

## 판정과 제한

- OSM 출처 역 전체와 22개 SHA256 고정 공식 역 파일을 같은 시설 후보 기준으로 비교했습니다. 후보가 없다는 결과는 공식 좌표가 없다는 증명이 아니라, 이 고정 자료의 같은 노선·같은 정규화 역명 행에서 찾지 못했다는 뜻입니다.
- 좌표 후보는 일치하는 역 시설과 공식 대표좌표를 입증하지 않습니다. 특히 다른 노선의 동명 역 좌표와 관광·주소 시설 좌표는 대체값으로 쓰지 않았습니다.
- 범위 밖·결측 좌표는 원천 오류 또는 미제공으로 기록했습니다. 좌표를 임의 보정하지 않았으며 기존 공식 정정·OSM 대체·좌표 null 결정을 검증했습니다.
- Comparison candidates do not replace baseline coordinates; exact station and coordinate authority require independent review.
