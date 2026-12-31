<a id="readme-top"></a>

# RailSketch

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![MapLibre](https://img.shields.io/badge/MapLibre-396CB2?style=flat-square&logo=maplibre&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white)
![Cloudflare Pages](https://img.shields.io/badge/Cloudflare%20Pages-F38020?style=flat-square&logo=cloudflarepages&logoColor=white)

전국 철도 기준망 위에 가상 노선을 그리고, 운행시간·공사비·수요 자료로 대안을 비교하는 브라우저 기반 지도 편집기입니다.

[**라이브 데모 »**](https://railsketch.pages.dev) · [노선 편집기](https://railsketch.pages.dev/editor) · [데이터 출처와 범위](https://railsketch.pages.dev/data-sources)

![RailSketch 첫 화면](docs/screenshots/home.jpg)

<!-- PORTFOLIO:FACTS:START -->
- 기간: 2026.09.29 ~ 현재 (진행 중) (active)
- 현재 스택: TypeScript, React, Vite, MapLibre GL JS, Python, Cloudflare Pages
- 현재 설명: 전국 철도망 위에 가상 노선을 그리고 운행 대안을 비교하는 지도 편집기
- 저장소: https://github.com/Ketose333/railsketch
- 데모: https://railsketch.pages.dev
<!-- PORTFOLIO:FACTS:END -->

## 목차

- [프로젝트 소개](#프로젝트-소개)
  - [주요 기능](#주요-기능)
  - [기술 스택](#기술-스택)
- [시작하기](#시작하기)
- [사용법](#사용법)
- [데이터와 정확도](#데이터와-정확도)
- [구조](#구조)
- [기준망 데이터 재생성](#기준망-데이터-재생성)
- [문서](#문서)
- [로드맵](#로드맵)
- [라이선스](#라이선스)
- [연락처](#연락처)

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 프로젝트 소개

실제 제안·계획 노선의 선형을 근거로 철도 소외 지역을 잇는 가상 철도망을 설계하고 비교하는 1인 프로젝트입니다. 현업자가 검토할 수 있는 설계를 목표로 하며, 현재는 자료 출처를 보존하는 평면 선형과 운행 대안 검토까지 제공합니다.

### 주요 기능

- 역을 추가하고 연결해 가상 노선을 그리며, 선형과 역 위치를 편집합니다.
- 제안 선형 GeoJSON을 가져와 원본과 설계안을 분리하고, 출처·좌표 품질·파일 해시·이용 조건을 보존합니다.
- 인구·종사자·관측 통행 자료로 대안을 비교하고, 선형 위 정차역 후보를 중복 없이 제안합니다. 자료가 없는 값은 0으로 대체하지 않습니다.
- 신설·기존선 활용 구간을 직접 분류하고, 출처와 기준연도가 있는 원/km 단가 범위로 공사비를 비교합니다. 선형을 바꾸면 재적용 전 총액을 숨깁니다.
- 모든 가상 노선에서 방향별 역간 운행시간·배차·정차·회차·편성 정원을 입력하고, 기준안·대안의 기대 통행시간과 필요 편성·계획 수송력을 같은 조건에서 비교합니다. 역간 운행시간은 선형과 차량 성능으로 추정해 채울 수 있습니다. 입력 근거와 고정안을 JSON에 보존하고 비교 CSV를 내보냅니다.
- 기준망의 역, 선로, 계획 상태를 레이어별로 확인하고 개별 항목을 강조할 수 있습니다.
- 도로 참고 선형을 적용해 구간을 다시 그려볼 수 있습니다. 결과는 시각 참고용이며 철도 설계 검증이 아닙니다.
- 선로와 하천의 2차원 교차를 검토합니다. 지하 깊이와 교량 높이 등은 판정하지 않습니다.
- 선택 노선 또는 전체 가상망의 지도·노선도를 PNG로 내보내고, JSON 작업 파일을 교환합니다. 작업은 브라우저 IndexedDB에 저장됩니다.

### 기술 스택

- **편집기**: [React](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/) + [Vite](https://vite.dev/), [MapLibre GL JS](https://maplibre.org/)
- **기준망 자료**: Python(osmium, shapely)으로 OpenStreetMap과 공공데이터를 정적 JSON으로 생성
- **배포**: [Cloudflare Pages](https://pages.cloudflare.com/) 정적 배포. 서버와 DB가 없으며 작업은 브라우저 IndexedDB와 JSON 파일에 저장
- **검증**: Vitest, Python unittest, GitHub Actions

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 시작하기

Node.js 20 이상과 npm이 필요합니다. 별도 백엔드나 환경변수는 필요하지 않습니다.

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

MapLibre는 설치된 패키지의 공식 main·shared·worker ESM을 빌드 전에 `public/`에 복사합니다. 프로덕션 편집기와 worker는 같은 `maplibre-gl-shared.mjs`를 재사용하며 외부 스크립트 CDN은 추가하지 않습니다. 세 `.mjs` 파일은 생성물로 Git에서 제외하고 배포에 모두 포함해야 합니다. `verify:release`가 누락과 상대 import를 검사하며, 배포 후 HTTP200과 JavaScript MIME을 확인합니다.

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 사용법

### 기본 흐름

1. 편집기를 열고 지도를 이동하거나 확대해 작업 구역을 찾습니다.
2. 가상 노선을 만들고 역을 추가한 뒤 역 사이를 연결합니다.
3. 노선과 역을 선택해 이름, 위치, 선형을 조정합니다. 기준망 목록에서 기존 노선을 검색·강조하거나 단독으로 봅니다.
4. 결과를 실제 지도 또는 추상 노선도로 확인하고 PNG로 내보냅니다.
5. 편집 작업을 다른 곳에서 이어가려면 JSON을 내보내 보관한 뒤 다시 가져옵니다.

도로 맞춤과 교차 표시는 참고 기능입니다. 운행 가능성, 토목 구조, 승하차 수요를 검증하지 않습니다.

### 지도 편집

- `선 그리기`: 빈 곳을 클릭하면 선이 이어지고, 기존 가상 선 위를 클릭하면 중간 앵커가 생깁니다. 선택한 구간의 `중간에 앵커 추가` 버튼도 사용할 수 있습니다.
- `역 추가`: 배치 미리보기를 확인한 뒤 클릭합니다. 화면에서 앵커 14px 이내면 앵커에, 선 24px 이내면 선 위에 붙습니다. 먼 곳을 누르면 가까운 끝을 연장합니다. 역을 끌어 앵커 가까이 놓을 때도 정확히 붙습니다.
- `선택과 이동`: 역을 끌면 선을 따라 이동합니다. 겹친 앵커나 곡선 손잡이는 Shift로 선택합니다. 다른 가상 노선의 선·역을 누르면 편집 대상을 바꿀 수 있습니다.
- 구간을 선택해 `직선`, `곡선`, `S자 곡선`을 고릅니다. S자 곡선은 두 손잡이를 독립적으로 조절합니다. 앵커 삽입은 기존 선 모양을 보존하고, 삭제는 인접 구간을 직선으로 잇습니다.
- 가상 역을 선택해 `환승 연결`에서 다른 노선의 역을 연결합니다. 지도의 `환승 연결` 도구로 기존 역 또는 다른 가상 역을 선택할 수도 있습니다. 가상 환승역은 연결된 모든 노선의 해당 앵커와 이름을 공유하며, 이동하면 접속 구간도 함께 바뀝니다. 환승 앵커를 삭제하려면 먼저 환승을 해제합니다.
- 상단 `파일` 메뉴에 `작업 열기`·`가져오기`·`JSON 내보내기`·`이미지로 내보내기`가 있고, `저장` 옆에 저장 상태(저장됨 시각 / 저장 안 된 변경 / 브라우저에 저장 전)를 표시합니다. 정차역 목록 아래에 역·선형 점·노선 한도를 보여 줍니다. `역 추가` 도구에서는 `지도 중앙에 역 추가`로 십자표 위치에 역을 놓을 수 있습니다.
- `이미지로 내보내기`에서 `선택 노선` 또는 `전체 가상망`과 `지도` 또는 `노선도`를 고릅니다. 전체 노선도에는 선 위 정차역이 2개 이상인 노선만 포함하며, 제외한 역·노선 수를 안내합니다. 전체 노선도는 크기가 부족하면 역 간격과 글자를 줄여 맞추고, 그래도 겹치면 더 큰 이미지 크기를 안내합니다.
- 노선도는 SVG로 확대·편집할 수 있으며 PNG도 선택할 수 있습니다. 두 형식은 같은 벡터 장면을 사용합니다. 지도는 PNG로 저장합니다.
- 노선도는 일반역과 환승역 기호를 구분하고, 짧은 단일 노선은 한 줄로 표시합니다. 전체망은 방향과 환승 관계를 보기 쉽게 단순화하며 실제 거리에 비례하지 않습니다. 공식 자료를 참고한 양식 결정은 [노선도 양식 기록](docs/audit/schematic-format.md)에 있습니다.
- 내보낸 노선도는 노선·역 이름과 기호를 중심으로 표시하며 통계·기술 안내 문구는 넣지 않습니다. 시나리오 이름은 이미지에서 생략하고 편집기·저장 파일에 보존합니다. 필요한 저작자 표시를 유지하고, 노선 흐름을 따라 환승역에서 단순하게 만나도록 배치합니다.
- 제목·범례·하단과 역명은 공통 간격으로 정렬하며, 노선·역명·환승 배지를 포함한 그림 전체를 내부 여백 가운데에 배치합니다.

### 운행·대안 분석

`운행·대안 분석`에서 대표 분석일·시간대·보행 가정과 출처를 입력한 뒤, 노선별 방향별 역간 주행초(정차 제외)·균등 배차·중간역 정차·양 끝 회차·편성 정원을 적용하세요. 기준안을 고정하고 가정을 바꾸면 같은 OD와 공통 조건으로 현재안과 비교합니다. 역간 주행초는 차량 성능을 골라 추정값으로 채울 수 있으며, 채운 뒤 확인하고 적용해야 결과에 반영됩니다. 기대 대기는 매 탑승 시 배차의 절반이며, 명시한 가상역 환승만 사용합니다. 수송력은 공급량으로 예상 수요가 아니며, 필요 편성에는 예비차가 포함되지 않습니다. 실제 시간표·보행망·운임·OD 배분과 B/C는 후속 단계입니다. 상세 수식과 저장 상한은 [분석 계약](docs/api-contract.md#운행-가정과-기준안대안-비교-2026-10-18-55)을 참고하세요.

편집기 주소에 `?example=express`를 붙여(`/editor?example=express`) 급행 비교 예제를 여세요. 합성 6역 예제에서 장거리·급행 통과역·반대 방향의 이동을 같은 조건으로 비교합니다. `운행 조건 바꾸기`에서 배차와 정차 패턴을 수정한 뒤 적용하면 시간 차이를 다시 계산합니다. 예제의 좌표·역명·운행 값은 실제 계획이나 관측 자료가 아닙니다.

`선택 통행`의 출발역·도착역을 고르고 `비교 목록에 추가`하면 최대20개 질문을 저장합니다. 질문은 시나리오 저장·JSON에 포함되고 CSV에도 대안별 시간 분해와 증감이 기록됩니다. 비교의 출발점과 외부 코드 재사용 확인은 [급행 비교 기록](docs/audit/express-comparison.md)을 참고하세요.

`제안 노선 설계`에서 계획 노선을 고르고, 해당 제안의 WGS84 단일 LineString GeoJSON과 출처를 가져오세요. 현재 계획 원장에는 정확한 선형 좌표가 없어 원천 파일이 필요합니다. 수요 자료는 [JSON 양식](public/data/proposal-demand-template.json)을 참고해 입력합니다. 양식의 빈 값과 예시 좌표는 실측 자료가 아닙니다.

역세권은 직선거리 가정이며 승객 예측이 아닙니다. 정차역 후보는 입력한 최대 개수·최소 역간 거리에서 알려진 기준망 역세권 밖 자료를 탐욕적으로 포괄합니다. 전역 최적 입지·철도 미설치 지역 판정·사업성 검증을 의미하지 않습니다. 실제 좌표 확보 경로와 정교화 과제는 [자료 조사](docs/audit/proposal-planning-sources.md)와 [설계 계약](docs/api-contract.md)을 참고하세요.

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 데이터와 정확도

현재 공개 묶음에는 대한민국 전국의 163개 노선 항목, 1,308개 역, 24,600개 선로 구간이 포함됩니다. 노선 항목은 운행 서비스 수와 같지 않습니다. 기준망은 모든 시설을 빠짐없이 담거나 측량 수준의 좌표를 제공한다고 보장하지 않습니다. 역 좌표는 시설 대표점일 수 있어 선로 중심선과 어긋날 수 있습니다.

공식 기관의 역 좌표와 표시명, OpenStreetMap의 선로·역·도로·하천 자료 등을 사용합니다. OpenStreetMap 자료에는 ODbL 1.0이 적용됩니다. 기준일, 개별 원천, 이용 조건과 범위 한계는 [데이터 출처 페이지](https://railsketch.pages.dev/data-sources)와 `public/data/coverage.json`을 확인해 주세요.

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 구조

| 경로 | 내용 |
|---|---|
| `src/` | 편집기, 지도 표현, 출처 페이지와 공통 설정 |
| `public/data/` | 기준망과 범위 정보 등 공개 정적 데이터 |
| `scripts/` | 기준망 자료 생성, 검증과 감사 도구 |
| `tests/` | 데이터 생성 및 검증 테스트 |
| `docs/` | 프로젝트 상태, 자료 범위, 좌표 감사와 디자인 참고 문서 |

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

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

### 전국 자료 재생성

철도·도로·건물·수계는 `src/data/coverage-scope.json`의 전국 범위와 `src/data/source-boundary.json`의 Geofabrik 추출 경계를 함께 사용합니다. 서울역 중심300km 후보를 전국 범위로 대체했습니다. 고정 원천은 기존 `south-korea-260928.osm.pbf`와 SHA256을 그대로 유지합니다. 공식 추출 `.poly`는2026-10-05 취득, SHA256 `2d79a5bab097f4ef1272a5ac18d4bcd3b880ceca7b2c47eecc01f8d4e14bfed5`이며 OSM 원천과 독립된 경계 참조입니다. 원장·좌표 근거와 새 계통은 `docs/audit/radial-coverage-sources.md`를 참조하세요. 공식 원천별 날짜 및 재배포 조건을 유지합니다.

도로·수계는0.08°, 건물은0.02° 격자를 씁니다. 건물은 기존처럼 생성 후 배포에 포함하는 비커밋 자료입니다. 색인에 없는 타일을 객체0개로 처리하지 않습니다. 북한·원천 밖 구간과 확인되지 않은 시설은 자료 공백으로 유지하며 전국 전수성과 설계 적합을 보장하지 않습니다.

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 문서

- [프로젝트 상태](docs/STATUS.md)
- [수요·경제성 분석의 다음 개발 제안](docs/audit/demand-economics-roadmap.md)
- [정적 데이터 계약](docs/api-contract.md)
- [기준망 범위 감사](docs/data-coverage-audit.md)
- [역 좌표와 선로 표시 대조](docs/audit/station-track-alignment.md)
- [역간 주행시간 추정 기록](docs/audit/run-time-estimate.md)
- [지도와 노선 편집 디자인 참고](docs/design-references.md)

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 로드맵

- [x] 전국 철도 기준망과 가상 노선 편집
- [x] 노선도·지도 이미지 내보내기
- [x] 운행 가정과 기준안·대안 비교, 급행 계통
- [x] 선형과 차량 성능에 따른 역간 주행시간 추정
- [ ] 시간표 생성과 출발시각 기준 경로 탐색
- [ ] 노선 분기를 노선도와 운행 분석에 반영
- [ ] 관측 자료로 검증한 수요 예측과 경제성 분석

세부 작업과 알려진 이슈는 [프로젝트 상태](docs/STATUS.md)에서 관리합니다.

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 라이선스

- 코드: 별도 오픈소스 라이선스는 지정되어 있지 않습니다.
- 역간 주행시간 추정: [포항 메트로](https://pmetro.0ver.me/)의 계산을 제작자 허락을 받아 옮겼습니다. 상세는 [추정 기록](docs/audit/run-time-estimate.md)에 있습니다.
- 데이터: OpenStreetMap에서 파생한 자료에는 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)이 적용됩니다. 공공데이터와 배경 지도는 각 제공 기관의 조건을 따르며, [데이터 출처 페이지](https://railsketch.pages.dev/data-sources)에 안내합니다.

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 연락처

- GitHub: [Ketose333](https://github.com/Ketose333)
- 문의: 이 저장소의 GitHub Issues

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>
