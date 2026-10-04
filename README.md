# RailSketch

RailSketch는 수도권과 충청권 기준망 위에서 가상 철도 노선을 만들고, 실제 지도 또는 추상 노선도로 내보내는 브라우저 기반 편집기입니다.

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

현재 공개 묶음에는 수도권과 충청권의 133개 노선 항목, 892개 역, 11,624개 선로 구간이 포함됩니다. 노선 항목은 운행 서비스 수와 같지 않습니다. 기준망은 모든 시설을 빠짐없이 담거나 측량 수준의 좌표를 제공한다고 보장하지 않습니다. 역 좌표는 시설 대표점일 수 있어 선로 중심선과 어긋날 수 있습니다.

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
