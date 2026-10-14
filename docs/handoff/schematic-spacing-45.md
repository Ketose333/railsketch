# 노선도·글자 여백 일관성 개선 (#45)

2026-10-15 · Normal · frontend/45-schematic-spacing · 기존 체크아웃. main8946a435·origin Ketose333/railsketch·깨끗한 트리 확인. 새 worktree·기존 백업 삭제·다른 체크아웃 변경 없음.

## G1 / 범위

- 사용자가 글자 여백과 노선도 여백의 비일관성을 지적했다. 카드 제목/부제/범례/하단과 노선도 내부의 역명/기호/범례 여백을 함께 정리한다.
- 현재 카드40/22/8/6 등 독립 숫자, 단일 역명 gap*.5·전체 gap, 실제 글자 잉크가 아닌 top baseline, label/line 전체 범위의 비대칭을 확인했다.
- 공통 간격과 행 영역을 도입하고, 실제 노선·기호·역명·배지 범위를 중심에 맞춘다. 글꼴 크기·선 두께는 유지하고 기존 직접 연결/공유 차선/회피/명시 환승/원본/출처/SVG·PNG 계약을 보존한다.
- 브라우저 경로: Browser plugin not available → 제공 Playwright MCP. 편집기 → 서울 도심 예시 가져오기 → 가로/세로 단일/전체 SVG·PNG 저장 → 글자 정렬/여백/원 중심/배지/예외 비교. 검수 서버·브라우저 종료.

## 담당 / 완료 기준

- core_37: schematicLayout/networkSchematic/Flow의 내부 padding·gap·실제 출력 범위 중심 정렬 helper와 해당 검사. 렌더링/routeImage 카드는 루트 담당.
- 루트: 카드 행 간격·렌더링의 글자 잉크 정렬·문서·실제 화면 검수·최종 검사·독립 리뷰·시크릿 스캔·PR/병합/배포·STATUS.
- 회귀 검사와 build/release PASS, 독립 P1 미해결0·등급 원문 확인, G1/G3.5/G6 기록 후 배포한다.

## 구현·검수

- 카드에 제목/부제/범례/하단 행 영역과 공통8unit gap/2gap 구역 간격을 도입했다. 첫 글자 열과 상하 pad를 맞췄으며 글꼴 실측으로 잉크를 정렬한다. 역명은 원과 가까운 box 경계에 잉크를 맞춰 각 방향에서 원 경계→글자 간격을 같게 한다.
- schematicSpacing helper가 단일/전체에 같은 inset/legend/gap을 제공하고 line casing·normal/linked/shared 원 외곽·라벨 예약칸/halo·배지 외곽을 합쳐 한 번에 중심 이동한다. 단일 줄바꿈 turns도 함께 이동한다. 원본·노선 흐름·회피·공유 차선·글꼴·출처·SVG/PNG 장면과 취소는 보존한다.
- G1: PASS — 근거3건: main/원격/깨끗한 트리·완료 PR 대조, 기존 독립 간격/leading 문제 확인, 직접/공유/회피/원본 회귀와 실제 예시 확인. 신규 원천 자료나 운영 설정 변경 없음.
- 자체 P3 1건: 새 단일 fixture coordinate/along 분모 불일치를 보완. 독립 원지적 [P3] 신규 공유역 fixture가 명시 환승의 앵커 조건을 만족하지 않습니다 → 실제 중앙 앵커 추가·segment1 t0/t1로 수정. 독립 P1 0·P2 0·P3 1→수정·재검토 잔존0, 원등급 유지. 독립10파일93 PASS·보완2파일13 PASS. 신규 폰트/URL/XML/보안 경계 변경 없음. G3.5: PASS.
- 메인 Vitest74파일885 PASS·1skip, TypeScript·build(4m49s)·기준망/라우팅·Python136·릴리스14,443파일/초기 JSON11,159,949bytes PASS. 기존 큰 JS 청크 경고 유지, 오류0.
- 실제 Chromium/Playwright(브라우저 플러그인 없음): 전체가로1200×675·단일세로1080×1350·흰색/반대방향공유 정사각1080×1080·20역 줄바꿈1200×675 SVG/PNG4쌍과 지도PNG1장 저장·문구/여백/기호/줄연결/색상/출처 검수. 4SVG 벡터·XML과 4PNG 치수 일치, 내장 글꼴 loaded 확인. 도심6역의 실제 원 외곽→glyph ink gap은 모두10px(실측오차<1e-12). 중앙 이동 검사에서 예약 범위의 좌우/상하 여백을 대조했다.
- UI1920×1080·390×844 형식/저장 확인, 모바일dialog366.6px·가로 넘침 없음. 콘솔 오류0. 기존wood-pattern 경고1과 임시 지도 캡처 때 외부 배경 스타일의 highway-shield/road_shield filter가 null을 숫자로 비교하는 경고3을 확인했다. 지도 PNG는 정상 저장·검수했으며 이번 여백 변경과 관련된 경고는 없다.
- 검수 SVG 계측 첫 시도에서 XML document의 createElement가 SVG namespace를 사용해 canvas를 만들지 못했고, HTML namespace canvas로 계측을 보완했다. 앱 오류가 아니다. 작업 브라우저·Vite5173/검수5174 종료, 리스너 없음. 생성한 예시/JSON/캡처는 저장소 외부 작업 폴더에 보존했다.
- CI·G6·병합·배포 결과는 완료 후 기록한다.
