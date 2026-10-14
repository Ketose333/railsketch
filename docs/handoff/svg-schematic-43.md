# SVG 노선도·노선 흐름 개선

이슈 #43 · Normal(새 SVG 문서 출력은 별도 보안 검토 포함) · 브랜치 `frontend/43-svg-schematic`. 기존 체크아웃에서 작업하고 새 worktree를 만들지 않는다.

## G1·사용자 결정

- main da018b51·origin `Ketose333/railsketch`·깨끗한 트리를 확인했다. PR #42까지의 원본/편집/환승/출처/AA 기능을 보존한다.
- 사용자가 '노선 흐름 우선: 환승역에서 단순하게 만나고 불필요한 꺾임을 줄이기'를 선택했다. 시청 주변과 전체 예시가 자연스러워지는 것이 완료 기준이다. 픽셀 중심 오차만으로 완료를 판단하지 않는다.
- 현재 균일 격자와 역쌍별 우회가 노선의 연속 방향을 잃게 만든다. 노선 전체의 방향·정차 순서·환승 접속을 고려해 배치하고 라벨을 배치된 선에서 피하도록 개선한다.
- SVG 벡터 노선도와 저장 형식을 추가하고 PNG도 같은 장면 기준을 사용한다. 지도는 기존 PNG, 노선도는 PNG/SVG. 기본 호출과 기존 JSON schemaVersion1 파일은 호환한다.
- `ExportFormat='png'|'svg'`, `ExportRequest.format?` 기본 png. `routeImageFilename(name,size,format='png')`. SVG 지도 요청은 명시 오류로 거절한다. UI는 노선도에서 파일 형식을 선택하고 SVG일 때 SVG 저장 버튼을 제공한다.
- SVG는 실제 path/circle/text를 보존하고 사용자 문자열은 XML 이스케이프한다. script/event/foreignObject/외부 사용자 URL을 넣지 않는다. 자기 포함 폰트 또는 검증한 글리프 처리를 사용하며 기존 폰트·취소/마감·출처·리소스 상한을 유지한다.
- Browser plugin not available: 제공 Playwright MCP로 서울 도심 예시와 단일/전체·공유/반대 방향·다크/라이트 SVG/PNG를 저장하고 SVG도 화면에 열어 검수한다. 테스트 서버와 브라우저는 종료한다.

## 담당

- 배치: networkSchematic/routing과 관련 helper·검사. 전체 노선의 연속 흐름, 단순 환승 접속, 다른 역/라벨/배지 회피와 복잡한 망 회귀.
- SVG: 벡터 장면/직렬화·폰트·routeImageExport와 관련 검사. 노선도 SVG 출력과 동일 기준 PNG, 안전한 문자열/색상·자원 정리.
- 루트: routeImage 형식 타입/파일명, UI와 검사, 계약/조사 문서, 실제 화면 검수·독립 코드/보안 리뷰·최종 검사·시크릿 스캔·PR·병합·배포·STATUS.
- pokemon-trades·기존 디렉터리/백업·TaeyulBot 연동은 변경하지 않는다. 새 의존성은 필요성을 먼저 공유한다.

## 구현·검수 (2026-10-15)

- 전체 노선의 주 진행 방향·순서를 먼저 맞추고 그 선을 피해 이름과 환승 배지를 놓는다. 시청 예시는 수직4역·수평3역의 공유 환승점으로 단순화됐고 5개 연결 모두 직접 연결이다. 순환·상충 제약·512노드 초과 등은 기존 안전한 배치로 돌아간다. 명시 환승과 공유 색상 차선·다른 역 회피·원본 입력 보존은 유지한다.
- SvgScene이 기존 카드 그리기의 실제 path/circle/text를 기록한다. SVG를 원본으로 저장하고 PNG도 동일 SVG를 내부 최대3배/4096px 제한으로 래스터화 후 한 번 축소한다. 지도 PNG는 기존 처리와 호환한다.
- 원본 CSS의 Unicode 범위와 빌드된 고정 WOFF2 URL을 사용한다. Vitest가 raw CSS를 비워 버리던 문제는 해당 원본 CSS만 처리하도록 설정해 해결했다. 글꼴 실패·실제 스트림 크기 제한·취소·늦은 decode/encode 결과와 URL/캔버스 해제를 검사했다.
- 자체 P2 1건: 폰트명·조건명만 들어 있던 SVG metadata에 공식 Pretendard OFL 원문·저작자·출처와 서울서체 조건·출처 링크를 보완했다. 독립 P3 1건: 반대 방향 검사 fixture의 geometry도 stations/along과 같은 역순으로 보완했다. 독립 리뷰 P1 0·P2 0·P3 1→수정·재검토 후 잔존0, 보안 신규 지적0. 독립8파일48 PASS·보완 후5파일26 PASS. G3.5: PASS — 원문 등급 유지·수정 근거 대조.
- 메인 최종 Vitest72파일868 PASS·1skip, 기준망·라우팅 검증 PASS·Python136 PASS. TypeScript·최종 build PASS, 릴리스14,443파일·초기 JSON11,159,949bytes PASS. 기존 큰 JS 청크 경고는 유지되며 빌드 오류는 없다. CI·G6·병합·배포는 완료 결과를 별도로 기록한다.
- 실제 화면: 서울 도심 전체망1200×675, 단일노선1080×1350, 반대 방향/흰색 공유망 라이트1080×1080를 SVG/PNG로 저장했다. 3종 모두 실제 벡터·XML 안전성과 PNG 치수 일치 확인. 최종 전체망 SVG는 path26·circle24·text15, 351,678bytes, 내장 폰트7개 모두 loaded·OFL metadata 포함. 시청 우회 제거·선과 원 정렬·글꼴·출처·색상을 눈으로 확인했다.
- UI1920×1080·390×844: 노선도 기본 SVG·PNG 선택·저장 명칭과 버튼·대화상자 폭366.6px/가로 넘침 없음 확인. SVG의 file: URL은 브라우저 정책으로 차단돼 이번 검수 파일6개만 읽는 loopback 서버로 직접 열었다. 첫 helper favicon404는 검수 서버 요청이며 editor 오류0/기존wood-pattern경고1. 최종 SVG는 외부 이미지·script·event·foreignObject0. 작업 브라우저·Vite5173·검수5174 서버 종료 및 리스너 없음 확인.
- 예시·PNG·SVG·모바일 캡처는 저장소 외부 작업 폴더에 보존했다. 기존 백업과 디렉터리는 삭제하지 않았다.
