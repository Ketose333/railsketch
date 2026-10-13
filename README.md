# RailSketch



## 목차

  - [주요 기능](#주요-기능)
- [사용법](#사용법)
- [데이터와 정확도](#데이터와-정확도)
- [기준망 데이터 재생성](#기준망-데이터-재생성)
- [문서](#문서)



- 역을 추가하고 연결해 가상 노선을 그리며, 선형과 역 위치를 편집합니다.
- 제안 선형 GeoJSON을 가져와 원본과 설계안을 분리하고, 출처·좌표 품질·파일 해시·이용 조건을 보존합니다.
- 인구·종사자·관측 통행 자료로 대안을 비교하고, 선형 위 정차역 후보를 중복 없이 제안합니다. 자료가 없는 값은 0으로 대체하지 않습니다.
- 신설·기존선 활용 구간을 직접 분류하고, 출처와 기준연도가 있는 원/km 단가 범위로 공사비를 비교합니다. 선형을 바꾸면 재적용 전 총액을 숨깁니다.
- 기준망의 역, 선로, 계획 상태를 레이어별로 확인하고 개별 항목을 강조할 수 있습니다.
- 도로 참고 선형을 적용해 구간을 다시 그려볼 수 있습니다. 결과는 시각 참고용이며 철도 설계 검증이 아닙니다.
- 선로와 하천의 2차원 교차를 검토합니다. 지하 깊이와 교량 높이 등은 판정하지 않습니다.
- 선택 노선 또는 전체 가상망의 지도·노선도를 PNG로 내보내고, JSON 작업 파일을 교환합니다. 작업은 브라우저 IndexedDB에 저장됩니다.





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



1. 편집기를 열고 지도를 이동하거나 확대해 작업 구역을 찾습니다.
2. 가상 노선을 만들고 역을 추가한 뒤 역 사이를 연결합니다.
4. 결과를 실제 지도 또는 추상 노선도로 확인하고 PNG로 내보냅니다.
5. 편집 작업을 다른 곳에서 이어가려면 JSON을 내보내 보관한 뒤 다시 가져옵니다.

도로 맞춤과 교차 표시는 참고 기능입니다. 운행 가능성, 토목 구조, 승하차 수요를 검증하지 않습니다.

### 지도 편집

- `선 그리기`: 빈 곳을 클릭하면 선이 이어지고, 기존 가상 선 위를 클릭하면 중간 앵커가 생깁니다. 선택한 구간의 `중간에 앵커 추가` 버튼도 사용할 수 있습니다.
- `역 추가`: 배치 미리보기를 확인한 뒤 클릭합니다. 화면에서 앵커 14px 이내면 앵커에, 선 24px 이내면 선 위에 붙습니다. 먼 곳을 누르면 가까운 끝을 연장합니다. 역을 끌어 앵커 가까이 놓을 때도 정확히 붙습니다.
- `선택과 이동`: 역을 끌면 선을 따라 이동합니다. 겹친 앵커나 곡선 손잡이는 Shift로 선택합니다. 다른 가상 노선의 선·역을 누르면 편집 대상을 바꿀 수 있습니다.
- 구간을 선택해 `직선`, `곡선`, `S자 곡선`을 고릅니다. S자 곡선은 두 손잡이를 독립적으로 조절합니다. 앵커 삽입은 기존 선 모양을 보존하고, 삭제는 인접 구간을 직선으로 잇습니다.
- 가상 역을 선택해 `환승 연결`에서 다른 노선의 역을 연결합니다. 지도의 `환승 연결` 도구로 기존 역 또는 다른 가상 역을 선택할 수도 있습니다. 가상 환승역은 연결된 모든 노선의 해당 앵커와 이름을 공유하며, 이동하면 접속 구간도 함께 바뀝니다. 환승 앵커를 삭제하려면 먼저 환승을 해제합니다.
- 노선도는 일반역과 환승역 기호를 구분하고, 짧은 단일 노선은 한 줄로 표시합니다. 전체망은 방향과 환승 관계를 보기 쉽게 단순화하며 실제 거리에 비례하지 않습니다. 공식 자료를 참고한 양식 결정은 [노선도 양식 기록](docs/audit/schematic-format.md)에 있습니다.





## 데이터와 정확도

현재 공개 묶음에는 대한민국 전국의 163개 노선 항목, 1,308개 역, 24,600개 선로 구간이 포함됩니다. 노선 항목은 운행 서비스 수와 같지 않습니다. 기준망은 모든 시설을 빠짐없이 담거나 측량 수준의 좌표를 제공한다고 보장하지 않습니다. 역 좌표는 시설 대표점일 수 있어 선로 중심선과 어긋날 수 있습니다.

공식 기관의 역 좌표와 표시명, OpenStreetMap의 선로·역·도로·하천 자료 등을 사용합니다. OpenStreetMap 자료에는 ODbL 1.0이 적용됩니다. 기준일, 개별 원천, 이용 조건과 범위 한계는 [데이터 출처 페이지](https://railsketch.pages.dev/data-sources)와 `public/data/coverage.json`을 확인해 주세요.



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




