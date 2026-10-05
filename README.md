# RailSketch

RailSketch는 실제 제안·계획 노선의 선형을 근거로 철도 소외 지역을 연결하는 가상 철도망을 설계하고, 수요 자료와 비용 가정을 비교하는 브라우저 기반 편집기입니다. 현업자가 검토할 수 있는 정교한 설계가 목표이며, 현재 단계는 자료 출처를 보존하는 평면 대안 검토입니다.

- [서비스 열기](https://railsketch.pages.dev/)
- [노선 편집기](https://railsketch.pages.dev/editor)
- [데이터 출처와 범위](https://railsketch.pages.dev/data-sources)

## 목차

- [주요 기능](#주요-기능)
- [기술 구성](#기술-구성)
- [빠른 시작](#빠른-시작)
- [사용법](#사용법)
- [프로젝트 구조](#프로젝트-구조)
- [로드맵과 상태](#로드맵과-상태)
- [데이터와 정확도](#데이터와-정확도)
- [라이선스](#라이선스)
- [기준망 데이터 재생성](#기준망-데이터-재생성)
- [문서](#문서)

## 주요 기능

![RailSketch 대문 실제 화면](docs/screenshots/home.jpg)

- 역을 추가하고 연결해 가상 노선을 그리며, 선형과 역 위치를 편집합니다.
- 제안 선형 GeoJSON을 가져와 원본과 설계안을 분리하고, 출처·좌표 품질·파일 해시·이용 조건을 보존합니다.
- 인구·종사자·관측 통행 자료로 대안을 비교하고, 선형 위 정차역 후보를 중복 없이 제안합니다. 자료가 없는 값은 0으로 대체하지 않습니다.
- 신설·기존선 활용 구간을 직접 분류하고, 출처와 기준연도가 있는 원/km 단가 범위로 공사비를 비교합니다. 선형을 바꾸면 재적용 전 총액을 숨깁니다.
- 기준망의 역, 선로, 계획 상태를 레이어별로 확인하고 개별 항목을 강조할 수 있습니다.
- 도로 참고 선형을 적용해 구간을 다시 그려볼 수 있습니다. 결과는 시각 참고용이며 철도 설계 검증이 아닙니다.
- 선로와 하천의 2차원 교차를 검토합니다. 지하 깊이와 교량 높이 등은 판정하지 않습니다.
- PNG 노선도와 JSON 작업 파일을 내보내고 가져옵니다. 작업은 브라우저 IndexedDB에 저장됩니다.

## 기술 구성

React, TypeScript, Vite, MapLibre GL JS를 사용합니다. 일반적인 개발과 정적 빌드에는 별도 백엔드나 환경변수가 필요하지 않습니다.

## 빠른 시작

필요 환경은 Node.js와 npm입니다.

```sh
npm install
npm run dev
```

개발 서버에서 `/`는 대문, `/editor`는 편집기, `/data-sources`는 자료 안내 페이지입니다. 검증 명령은 다음과 같습니다.

```sh
npm test
npm run build
npm run verify:release
```

## 사용법

`제안 노선 설계`에서 계획 노선을 고르고, 해당 제안의 WGS84 단일 LineString GeoJSON과 출처를 가져오세요. 현재 계획 원장에는 정확한 선형 좌표가 없어 원천 파일이 필요합니다. 수요 자료는 [JSON 양식](public/data/proposal-demand-template.json)을 참고해 입력합니다. 양식의 빈 값과 예시 좌표는 실측 자료가 아닙니다. 기존 노선의 최소 환승 경로 탐색은 제거했으며, 이전 작업 파일의 선형과 생성 메타데이터는 계속 읽을 수 있습니다.

역세권은 직선거리 가정이며 승객 예측이 아닙니다. 정차역 후보는 입력한 최대 개수·최소 역간 거리에서 알려진 기준망 역세권 밖 자료를 탐욕적으로 포괄합니다. 전역 최적 입지·철도 미설치 지역 판정·사업성 검증을 의미하지 않습니다. 실제 좌표 확보 경로와 정교화 과제는 [자료 조사](docs/audit/proposal-planning-sources.md)와 [설계 계약](docs/api-contract.md)을 참고하세요.

1. 편집기를 열고 지도를 이동하거나 확대해 작업 구역을 찾습니다.
2. 가상 노선을 만들고 역을 추가한 뒤 역 사이를 연결합니다.
3. 노선과 역을 선택해 이름, 위치, 선형을 조정합니다. 기준망 레이어를 켜서 기존 역과 선로를 참고할 수 있습니다.
4. 결과를 실제 지도 또는 추상 노선도로 확인하고 PNG로 내보냅니다.
5. 편집 작업을 다른 곳에서 이어가려면 JSON을 내보내 보관한 뒤 다시 가져옵니다.

도로 맞춤과 교차 표시는 참고 기능입니다. 운행 가능성, 토목 구조, 승하차 수요를 검증하지 않습니다.

## 프로젝트 구조

| 경로 | 내용 |
|---|---|
| `src/` | 편집기, 지도 표현, 출처 페이지와 공통 설정 |
| `public/data/` | 기준망과 범위 정보 등 공개 정적 데이터 |
| `scripts/` | 기준망 자료 생성, 검증과 감사 도구 |
| `tests/` | 데이터 생성 및 검증 테스트 |
| `docs/` | 프로젝트 상태, 자료 범위, 좌표 감사와 디자인 참고 문서 |

## 로드맵과 상태

현재 알려진 작업과 인프라 상태는 [프로젝트 상태 문서](docs/STATUS.md)에서 확인할 수 있습니다. 기준망은 조사 및 보완 중입니다.

## 데이터와 정확도

현재 공개 묶음에는 대한민국 전국의 163개 노선 항목, 1,304개 역, 24,600개 선로 구간이 포함됩니다. 노선 항목은 운행 서비스 수와 같지 않습니다. 기준망은 모든 시설을 빠짐없이 담거나 측량 수준의 좌표를 제공한다고 보장하지 않습니다. 역 좌표는 시설 대표점일 수 있어 선로 중심선과 어긋날 수 있습니다.

공식 기관의 역 좌표와 표시명, OpenStreetMap의 선로·역·도로·하천 자료 등을 사용합니다. OpenStreetMap 자료에는 ODbL 1.0이 적용됩니다. 기준일, 개별 원천, 이용 조건과 범위 한계는 [데이터 출처 페이지](https://railsketch.pages.dev/data-sources)와 `public/data/coverage.json`을 확인해 주세요.

## 라이선스

코드와 각 공공 데이터는 해당 저장소 또는 제공 기관의 라이선스를 따릅니다. OpenStreetMap에서 파생한 데이터에는 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)이 적용됩니다. 외부 배경 지도와 자료의 출처 및 사용 조건은 서비스의 데이터 출처 페이지에 안내되어 있습니다.

## 기준망 데이터 재생성

이 절차는 기준망을 갱신하는 개발자에게만 필요합니다. 원본 추출물과 공공데이터 파일은 저장소 밖에 보관하고, 생성기가 검증하는 고정 원본을 사용하세요. 아래 `<data-cache>`는 원본을 둔 저장소 밖 폴더 경로로 바꿔 입력하세요. 원본 파일이나 개인 기기 경로를 저장소에 추가하지 마세요.

```sh
python -m pip install --only-binary=:all: osmium==4.3.1 shapely==2.1.2
python scripts/build_baseline.py --osm <data-cache>/south-korea.osm.pbf --stations-dir <data-cache>/stations
python scripts/build_obstacles.py --osm <data-cache>/south-korea.osm.pbf
python scripts/build_roads.py --osm <data-cache>/south-korea.osm.pbf
python scripts/audit_unassigned_tracks.py --osm <data-cache>/south-korea.osm.pbf
python scripts/audit_track_evidence.py --osm <data-cache>/south-korea.osm.pbf
python scripts/validate_baseline.py
python -m unittest discover -s tests
```

## 문서

- [프로젝트 상태](docs/STATUS.md)
- [정적 데이터 계약](docs/api-contract.md)
- [기준망 범위 감사](docs/data-coverage-audit.md)
- [역 좌표와 선로 표시 대조](docs/audit/station-track-alignment.md)
- [지도와 노선 편집 디자인 참고](docs/design-references.md)


### 전국 자료 재생성

철도·도로·건물·수계는 `src/data/coverage-scope.json`의 전국 범위와 `src/data/source-boundary.json`의 Geofabrik 추출 경계를 함께 사용합니다. 서울역 중심300km 후보를 전국 범위로 대체했습니다. 고정 원천은 기존 `south-korea-260928.osm.pbf`와 SHA256을 그대로 유지합니다. 공식 추출 `.poly`는2026-10-05 취득, SHA256 `2d79a5bab097f4ef1272a5ac18d4bcd3b880ceca7b2c47eecc01f8d4e14bfed5`이며 OSM 원천과 독립된 경계 참조입니다. 원장·좌표 근거와 새 계통은 `docs/audit/radial-coverage-sources.md`를 참조하세요. 공식 원천별 날짜 및 재배포 조건을 유지합니다.

도로·수계는0.08°, 건물은0.02° 격자를 씁니다. 건물은 기존처럼 생성 후 배포에 포함하는 비커밋 자료입니다. 색인에 없는 타일을 객체0개로 처리하지 않습니다. 북한·원천 밖 구간과 확인되지 않은 시설은 자료 공백으로 유지하며 전국 전수성과 설계 적합을 보장하지 않습니다.
