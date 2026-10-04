# 도로 참고 선형 자료 감사 (#59 단계 2, 2026-10-02)

가상 노선의 선택 구간을 주요도로에 맞춰 그리는 "도로 따라가기"용 정적 그래프입니다. 결과는 사용자의 가상안을 위한 참고 형상입니다. 공식 철도 선형, 자동 보정, 철도 설계 적합, 충돌·운행 가능 여부를 인증하지 않습니다.

## 원천

| 항목 | 값 |
|---|---|
| 원천 | OpenStreetMap contributors / Geofabrik 대한민국 추출 (`https://download.geofabrik.de/asia/south-korea.html`) |
| 파일·기준일 | `south-korea-260928.osm.pbf` · 2026-09-28 |
| SHA-256 | `7ca21942bb70064b12fa4b619d1bc123a99223bd3a8a207998691ef9bf0600ff` (생성 시 검증, 불일치면 중단) |
| 범위 | WGS84 `[126.1, 36.7, 127.9, 38.3]` (도로·하천·건물 참고 자료 범위, 확장된 철도 조사 범위와 별개) |
| 라이선스 | ODbL 1.0 (출처 안내 `public/data-sources.html` "도로 참고 선형 자료" 절) |
| 재생성 | `python scripts/build_roads.py --osm <PBF 경로>` → `public/data/roads/` |

## 추출 규칙

- 포함: `highway` = primary, secondary, tertiary, primary_link, secondary_link, tertiary_link (6종).
- 제외: motorway·trunk(및 각 _link), residential·unclassified·service 등 생활도로·진입로, construction/proposed, `area=yes`, 유효 좌표가 없거나 2점 미만인 way, bbox와 만나지 않는 way.
- 접속: 포함된 way 사이의 **공유 OSM 노드 ID로만** 연결합니다. 좌표가 같거나 평면에서 교차해도 노드를 공유하지 않으면(고가·지하 교차 등) 연결하지 않습니다. bridge/tunnel/layer 태그를 보존합니다.
- edge: 원 way를 그래프 노드(way 끝점과 포함 way 사이에서 두 번 이상 쓰인 노드)에서 나눈 조각입니다. 식별자는 `(wayId, segment)`입니다.
- 경계: bbox를 넘는 way도 원래 노드·edge를 그대로 유지하고, 좌표 기반 새 접속을 만들지 않습니다. 타일은 edge가 실제로 지나는 0.04° 격자마다 같은 행을 복제하며, 클라이언트가 `(wayId, segment)`로 중복을 제거합니다.

## compact JSON 형식

색인 `public/data/roads/index.json`:

```json
{"schemaVersion":1,"kind":"road-reference","bbox":[126.1,36.7,127.9,38.3],"origin":[126.0,36.5],"tileSize":0.04,
 "sourceName":"…","sourceUrl":"https://download.geofabrik.de/asia/south-korea.html","sourceDate":"2026-09-28",
 "sourceSha256":"7ca2…00ff","license":"ODbL-1.0","roadKinds":["primary","secondary","tertiary","primary_link","secondary_link","tertiary_link"],
 "nodeFields":["id","lonE6","latE6"],"edgeFields":["wayId","segment","fromNode","toNode","kind","bridge","tunnel","layer","shape"],
 "coordinateScale":1000000,"tiles":{"x_y":{"edges":N,"nodes":M,"bytes":B,"sha256":"…"}}}
```

타일 `public/data/roads/{x}_{y}.json`(색인과 같은 폴더, 키는 음이 아닌 정수 `x_y`만 허용, `x=floor((lon-126.0)/0.04)`, `y=floor((lat-36.5)/0.04)`):

```json
{"schemaVersion":1,"tile":"x_y","nodes":[[osmNodeId,lonE6,latE6],…],
 "edges":[[wayId,segment,fromNodeId,toNodeId,kindIndex,bridge01,tunnel01,layer,[dLonE6,dLatE6,…]],…]}
```

- 좌표는 정수 microdegree(1e-6°)입니다. 노드 ID는 양의 safe integer(≤ 2^53−1)입니다.
- `shape`는 양끝을 뺀 내부점을 이전 점과의 microdegree 차분 쌍으로 적은 것입니다. 시작점은 `fromNode` 좌표이고 마지막 점은 `toNode` 좌표입니다.
- 타일에는 그 타일 edge가 참조하는 양끝 노드가 모두 들어 있습니다. 노드는 타일 밖에 있을 수 있고, 같은 노드는 타일 사이에서 동일합니다.
- 각 타일의 바이트 수와 SHA-256은 색인에 기록합니다. 런타임(`src/lib/roads.ts`)과 배포 검사(`scripts/verify-release.mjs`)가 둘 다 검증합니다. `public/data/**`는 `.gitattributes`로 줄바꿈 변환을 하지 않습니다.
- 형식 회귀 테스트: `tests/test_build_roads.py`(작은 OSM XML fixture와 커밋된 자료의 해시), `src/lib/roads.test.ts`, `scripts/verify-release.test.mjs`.

## 실측 (2026-10-02, 위 고정 PBF)

| 항목 | 값 |
|---|---|
| 포함 way | 73,245 |
| 그래프 노드 | 77,715 |
| 원 edge | 103,361 (그중 격자 안 103,356; bbox 밖으로 나간 edge 5개는 타일에 없음) |
| 타일 파일 | 1,351 + 색인 1 = 1,352개 |
| 타일 행 합계 | edge 110,893행 · node 91,372행 (경계 복제 포함) |
| 타일 바이트 합계 | 14,010,705 bytes (gzip 약 5.16MB) |
| 색인 | 164,179 bytes |
| 최대 타일 | 102,249 bytes · 최대 edge 1,080행 |
| 가장 큰 타일 25개 합 | 4MiB 미만 (테스트로 고정) |
| 제외 | 범위 밖 way 125,624 · 2점 미만 1 · 좌표 없음 0 · area 0 |

격자 크기 비교(같은 원천): 0.02°는 4,456파일·16.6MB·최대 35KB, 0.05°는 884파일·13.5MB·최대 122KB였습니다. 0.04°를 택한 이유는 다음과 같습니다. 요청 25타일 상한 안에서 약 0.2°(수도권 위도 약 17~22km) 범위를 다룰 수 있고, 최악의 25타일 합도 4MiB 응답 상한 안에 듭니다. Cloudflare Pages 제한(파일당 25MiB, 정적 파일 2만 개)은 배포 검사(`fileCount` 6,267)로 확인합니다.

## 런타임 상한과 실패 처리

스냅 100m, 요청 25타일, 응답 본문 합 4MiB(헤더 값을 믿지 않고 실제로 읽은 바이트로 셈), 색인 1MiB, 그래프 노드 10만·edge 20만, 탐색 확장 10만·대기열 20만, fetch 타임아웃 10초, 파싱 타일 캐시 64개, 전체 샘플점 2000점을 둡니다. 경로 탐색은 선택 구간 bbox에 0.01° 여유를 둔 범위 안에서만 하고, 2,000회 확장마다 이벤트 루프에 양보해 취소할 수 있습니다. 결과는 앵커→투영점 보조 직선과 도로 형상을 잇고, 2m(곡선 sampler 평탄도) Douglas-Peucker로 줄입니다. 어떤 실패든 원본을 보존하고 이유와 "구간 나누기"를 안내합니다. 편집·undo·새 파일·다른 선택·테마 변경·언마운트·새 요청 뒤의 늦은 결과는 적용하지 않습니다.

추가 상한(보안 리뷰 반영):

- 격자 400칸(`maxCells`): 선택 bbox가 덮는 격자 칸 수 `(x1-x0+1)*(y1-y0+1)`를 순회 전에 비교하고, 넘으면 구간 나누기를 안내합니다.
- 원시 경로 2만 점(`maxRawPathPoints`): Douglas-Peucker 단순화 전 탐색 결과 점 수가 넘으면 원본을 보존하고 실패로 처리합니다.
- 색인 격자 고정값 검증: 런타임(`parseRoadIndex`)은 생성기와 정확히 같은 `bbox [126.1,36.7,127.9,38.3]`, `origin [126,36.5]`, `tileSize 0.04`인 색인만 받습니다. 형식 필드(roadKinds·nodeFields·edgeFields·coordinateScale 1,000,000)와 원천 SHA·ODbL도 일치해야 합니다.
- 동시 예산 규칙(4MiB): ① 요청 전에 받을 타일들의 색인 `bytes` 합을 예약 검사해 넘으면 아무것도 받지 않습니다. ② 각 응답은 자기 색인 `bytes`를 넘는 순간 `reader.cancel()`로 중단합니다. ③ 동시 worker가 함께 쓰는 공유 예산에서 청크마다 바로 차감해 넘는 순간 중단합니다. arrayBuffer 경로도 같은 규칙입니다. 타일 하나가 실패하면 내부 AbortController로 나머지 요청도 중단합니다.

## 배포 검사(`scripts/verify-release.mjs`)

- 도로 자료는 선택 포함입니다. 도로 색인이 없는 빌드는 "미포함"으로 통과합니다. 색인 없이 도로 파일만 있으면 실패합니다.
- 색인: 1MiB 이하. schemaVersion·kind·원천 SHA·ODbL·출처를 확인하고, 형식 필드(roadKinds·nodeFields·edgeFields·coordinateScale·origin·bbox·tileSize)는 런타임과 정확히 같아야 합니다.
- 가장 큰 타일 25개(런타임 요청 상한)의 `bytes` 합이 4MiB 미만이어야 합니다.
- 타일마다 파일 존재, 실제 크기와 색인 `bytes`의 일치, 타일당 1MiB 이하, SHA-256 일치, `tile` 키와 nodes/edges 항목 수 일치를 확인합니다. 색인에 없는 도로 파일은 거부합니다.

## 한계

- 주요도로 후보망일 뿐 전수 도로망이나 차량 길찾기가 아닙니다. 고속도로·자동차전용도로·생활도로를 따라가지 않습니다.
- 거리 기준 양방향 기하 경로입니다. 일방통행·회전 제한·통행 허가·차로 폭·고도·철도 곡선반경·구배를 반영하지 않습니다.
- OSM의 누락·오류·태그 차이가 그대로 반영됩니다. 2026-09-28 이후 변경은 반영되지 않습니다.
- 공식 철도 선형 자동 보정, 설계 적합, 충돌·운행 가능 인증이 아닙니다. 기관 자료와 `completeness: draft`, #14 제한은 그대로 유지합니다.
