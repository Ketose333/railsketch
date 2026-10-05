# 공식 역 좌표와 OSM 출처 시설 대조

- 대조 규칙: `same normalized station name and exact baseline lineId; parenthetical labels, spaces, and trailing 역 are normalized`
- OSM 출처 기준역: 403개
- 같은 노선·정규화 역명 공식 후보: 25개 역, 원천 행 29개
- 같은 노선·역명 후보 없음: 378개
- 후보 좌표 유효 19개, 누락 5개, 범위 오류 1개
- 유효 후보의 현 OSM 표시점 거리: 300m 이내 0개, 300m 초과 19개 (후보 거리 통계이며 자동 채택 기준 아님)
- 저장된 좌표 이상 34건: 공식 원천 행 검증 34건, 정정 원천 행 검증 4건

## 같은 노선·역명 공식 후보

| 역 | 노선 | 공식 원천 후보 | 공식 좌표 | OSM 좌표와 거리 | 검토 상태 |
| --- | --- | --- | --- | ---: | --- |
| 청산 | `seoul-metro-1` | [15041300](https://www.data.go.kr/data/15041300/fileData.do) `[127.045891, 37.73873]` | `[127.073676, 37.994333]` | 28526m | `official_candidate_coordinate_available` |
| 원흥 | `seoul-metro-3` | [15041302](https://www.data.go.kr/data/15041302/fileData.do) `[126.873239, 37650709.0]` | `[126.873738, 37.650495]` | 측정 불가 | `official_candidate_coordinate_invalid` |
| 화정 | `seoul-metro-3` | [15041302](https://www.data.go.kr/data/15041302/fileData.do) `[126.832503, 37.637837]` | `[126.832623, 37.634596]` | 361m | `official_candidate_coordinate_available` |
| 별내별가람 | `seoul-metro-4` | [15041303](https://www.data.go.kr/data/15041303/fileData.do) `[127.1913, 37.7053]` | `[127.116952, 37.668094]` | 7741m | `official_candidate_coordinate_available` |
| 산본 | `seoul-metro-4` | [15041303](https://www.data.go.kr/data/15041303/fileData.do) `[126.925537, 37.350297]` | `[126.932164, 37.357543]` | 996m | `official_candidate_coordinate_available` |
| 발곡 | `uijeongbu-lrt` | [15041325](https://www.data.go.kr/data/15041325/fileData.do) `[127.008569, 37.275361]` | `[127.052934, 37.726997]` | 50372m | `official_candidate_coordinate_available` |
| 김포공항 | `arex-airport-railroad` | [15041331](https://www.data.go.kr/data/15041331/fileData.do) `[126.802512, 37.566773]` | `[126.801549, 37.561791]` | 560m | `official_candidate_coordinate_available` |
| 인천공항2터미널 | `arex-airport-railroad` | [15041331](https://www.data.go.kr/data/15041331/fileData.do) `[126.440614, 37.479174]` | `[126.4335, 37.468891]` | 1304m | `official_candidate_coordinate_available` |
| 송도 | `korail-suin-bundang` | [15041333](https://www.data.go.kr/data/15041333/fileData.do) `[126.678991, 37.417769]` | `[126.653872, 37.430304]` | 2620m | `official_candidate_coordinate_available` |
| 수서 | `korail-suin-bundang` | [15041333](https://www.data.go.kr/data/15041333/fileData.do) `[127.676, 37.29148]` | `[127.101851, 37.487077]` | 55191m | `official_candidate_coordinate_available` |
| 청명 | `korail-suin-bundang` | [15041333](https://www.data.go.kr/data/15041333/fileData.do) `[127.045063, 37.580148]` | `[127.079489, 37.259998]` | 35729m | `official_candidate_coordinate_available` |
| 동천 | `shinbundang` | [15041337](https://www.data.go.kr/data/15041337/fileData.do) `[127.0609, 37.2016]` | `[127.102848, 37.337877]` | 15601m | `official_candidate_coordinate_available` |
| 상현 | `shinbundang` | [15041337](https://www.data.go.kr/data/15041337/fileData.do) `None` | `[127.069337, 37.297414]` | 측정 불가 | `official_candidate_coordinate_missing` |
| 판교(판교테크노밸리) | `shinbundang` | [15041337](https://www.data.go.kr/data/15041337/fileData.do) `[127.0644, 37.2337]` | `[127.111187, 37.394364]` | 18338m | `official_candidate_coordinate_available` |
| 갈매 | `korail-gyeongchun` | [15041483](https://www.data.go.kr/data/15041483/fileData.do) `[127.11, 37.63]` | `[127.1147, 37.633955]` | 604m | `official_candidate_coordinate_available` |
| 광운대 | `korail-gyeongchun` | [15041483](https://www.data.go.kr/data/15041483/fileData.do) `None` | `[127.062185, 37.623517]` | 측정 불가 | `official_candidate_coordinate_missing` |
| 망우 | `korail-gyeongchun` | [15041483](https://www.data.go.kr/data/15041483/fileData.do) `None` | `[127.092094, 37.600158]` | 측정 불가 | `official_candidate_coordinate_missing` |
| 사릉 | `korail-gyeongchun` | [15041483](https://www.data.go.kr/data/15041483/fileData.do) `[127.127208, 37.642221]` | `[127.17691, 37.651114]` | 4486m | `official_candidate_coordinate_available` |
| 상봉 | `korail-gyeongchun` | [15041483](https://www.data.go.kr/data/15041483/fileData.do) `None` | `[127.086578, 37.597531]` | 측정 불가 | `official_candidate_coordinate_missing` |
| 성남 | `korail-gyeonggang` | [15041486](https://www.data.go.kr/data/15041486/fileData.do) `None` | `[127.120619, 37.394745]` | 측정 불가 | `official_candidate_coordinate_missing` |
| 한국항공대 | `korail-gyeongui-jungang-main` | [15041487](https://www.data.go.kr/data/15041487/fileData.do) `[126.832503, 37.637837]`<br>[15041487](https://www.data.go.kr/data/15041487/fileData.do) `[126.832503, 37.637837]` | `[126.867759, 37.603232]` | 4945m | `official_candidate_coordinate_available` |
| 검암 | `incheon-metro-2` | [15083751](https://www.data.go.kr/data/15083751/fileData.do) `[126.671221, 37.568611]` | `[126.675699, 37.56852]` | 395m | `official_candidate_coordinate_available` |
| 춘의 | `seoul-metro-7` | [15041306](https://www.data.go.kr/data/15041306/fileData.do) `None`<br>[15083751](https://www.data.go.kr/data/15083751/fileData.do) `[126.703493, 37.508662]` | `[126.787177, 37.503744]` | 7402m | `official_candidate_coordinate_available` |
| 감곡장호원 | `korail-jungbunaeryuk-line` | [15127532](https://www.data.go.kr/data/15127532/fileData.do) `[127.3803, 37.0727]` | `[127.63562, 37.127043]` | 23436m | `official_candidate_coordinate_available` |
| 발산 | `seoul-metro-5` | [15041304](https://www.data.go.kr/data/15041304/fileData.do) `[126.82693, 37.562182]`<br>[15041304](https://www.data.go.kr/data/15041304/fileData.do) `[126.82693, 37.562182]`<br>[15099316](https://www.data.go.kr/data/15099316/fileData.do) `[126.82693, 37.562182]` | `[126.837513, 37.558457]` | 1021m | `official_candidate_coordinate_available` |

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
| 청산 | `seoul-metro-1` | `valid` | OSM node 11433141476 | 원천 일치 |
| 원흥 | `seoul-metro-3` | `out_of_range` | OSM node 5991943866 | 원천 일치 |
| 화정 | `seoul-metro-3` | `valid` | OSM node 5991943795 | 원천 일치 |
| 산본 | `seoul-metro-4` | `valid` | OSM node 5347811352 | 원천 일치 |
| 별내별가람 | `seoul-metro-4` | `valid` | OSM node 9589229143 | 원천 일치 |
| 수서 | `korail-suin-bundang` | `valid` | OSM node 5909995038 | 원천 일치 |
| 청명 | `korail-suin-bundang` | `valid` | OSM node 7287966289 | 원천 일치 |
| 송도 | `korail-suin-bundang` | `valid` | OSM node 5910775256 | 원천 일치 |
| 판교(판교테크노밸리) | `shinbundang` | `valid` | OSM node 5624997112 | 원천 일치 |
| 상현 | `shinbundang` | `missing` | OSM node 3492346917 | 원천 일치 |
| 동천 | `shinbundang` | `valid` | OSM node 4820118359 | 원천 일치 |
| 발곡 | `uijeongbu-lrt` | `valid` | OSM node 5350757262 | 원천 일치 |
| 김포공항 | `arex-airport-railroad` | `valid` | OSM node 5919544712 | 원천 일치 |
| 인천공항2터미널 | `arex-airport-railroad` | `valid` | OSM node 5919544837 | 원천 일치 |
| 광운대 | `korail-gyeongchun` | `missing` | OSM node 5887905555 | 원천 일치 |
| 상봉 | `korail-gyeongchun` | `missing` | OSM node 5887905554 | 원천 일치 |
| 망우 | `korail-gyeongchun` | `missing` | OSM node 3990991809 | 원천 일치 |
| 갈매 | `korail-gyeongchun` | `valid` | OSM node 5884250498 | 원천 일치 |
| 사릉 | `korail-gyeongchun` | `valid` | OSM node 5884250545 | 원천 일치 |
| 성남 | `korail-gyeonggang` | `missing` | OSM node 11778014346 | 원천 일치 |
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
