# 내보내기 부제 제거·임시 이미지 정리 (#47)

2026-10-15 · Normal · frontend/47-remove-export-subtitle · 기존 체크아웃. main43fac13a·origin Ketose333/railsketch·깨끗한 트리 확인. 새 worktree 없음.

## G1 / 범위

- 사용자가 이미지의 '서울 도심 환승망 검수' 부제 제거와 그 후 임시 이미지 전체 정리를 요청했다.
- 내보내기 옵션·글자·부제 예약 공간을 함께 제거한다. 편집기와 JSON의 실제 시나리오 이름·제목/노선 범례·저작자·SVG/PNG·기존 여백/환승/원본/취소를 보존한다.
- 이전 요청의 includeScenarioName 플래그는 optional legacy 입력으로 받아도 출력에 사용하지 않는다. cardLayout의 이전 네 번째 인수도 여백을 만들지 않는다.
- 검수 흐름: 편집기 → 도심 검수망 가져오기 → 전체 SVG/PNG·지도 PNG 저장 → 부제/빈 행 없음·필수 정보 유지 확인 → 배포 결과 대조.
- Browser plugin not available → 제공 Playwright MCP. 검수 서버/브라우저 종료 후 생성한 임시 이미지도 정리한다.
- 삭제 후보는 저장소 밖 작업 폴더 루트29개와 .playwright-mcp14개(모두 RailSketch 이름의 생성 PNG/SVG), 현재 대화 시각화 폴더는 이미지0개다. 검수 후 새 이미지 포함해 정확한 파일 목록·경로·해시를 재확인하고 literal 파일만 삭제한다. 첨부 원본/저장소 이미지 자산/JSON/일반 백업/디렉터리/다른 체크아웃은 정리 대상이 아니다.

## 완료 기준

- UI/렌더링/이전 플래그 무시와 공간 회수 회귀 검사·build/release·독립 리뷰·G1/G3.5/G6·시크릿 스캔 통과.
- PR 병합과 안정 주소 배포·실제 저장 확인, STATUS 갱신.
- 생성 임시 이미지만 파일별 삭제하고 잔여0 확인. 삭제 명세는 이미지가 아닌 임시 JSON으로 보관한다.

## 구현·메인 검수 / G3.5
- UI의 이름 옵션·빈 표시 fieldset, 출력 부제·예약행·이름 폰트 요청 제거. 편집기/JSON 이름은 유지한다.
- legacy includeScenarioName true/false/생략은 같은 SVG, map PNG는 같은 compact layout. 원본 불변·필수 출처·기존 간격·글꼴·취소·정리 검증.
- 메인 Vitest74파일889 PASS·1skip, TypeScript PASS. 독립 리뷰11파일86 PASS, P1/P2/P3 0. 보안 경계 변경 없음.
- Playwright: 도심2노선/6역을 가져와 라이트 SVG/PNG·다크 SVG/PNG·전체망 지도PNG 실제 저장 성공. 부제 미포함, 제목·노선명·6역·필수 출처 유지. 1200×675 네트워크 지도 영역 y163→131, 하단 유지. SVG14개 text 확인, 다크·라이트 PNG 시각 확인.
- 390px 대화상자 가로 넘침0(scroll/client365px), 시나리오 옵션·빈 fieldset0. editor/map 콘솔 오류0, 기존 지도 wood-pattern/road-shield 경고4. 최초 개발 서버 응답 지연 뒤 정상 로드·실제 저장 완료.
- 이미지 정리는 안정 배포 실검수 뒤 수행하며 원본 첨부·JSON3개의 SHA256을 별도 기록했다.

## G6·병합·배포·정리 완료
- TypeScript/build·릴리스14,443파일(초기 JSON11,159,949bytes) PASS. GitHub verify2m16s PASS(Python136 포함), 정확한 HEAD1e676755·원격 main 조상·자체/독립 P1=0 확인 후 G6 PASS.
- PR #48 squash28dbc70f, 병합 트리와 검수 브랜치 파일 일치. 이슈 #47 트러블슈팅 기록.
- Cloudflare Pages 신규2/재사용14,441, 버전 https://03944afb.railsketch.pages.dev · 안정 https://railsketch.pages.dev. 두 주소40응답 HTTP200/MIME/검수 빌드 바이트 일치.
- 안정 사이트에서 도심 전체망 SVG351,083bytes·PNG1200×675 저장 성공. SVG 바이트 및 PNG 픽셀 검수본 완전 일치, 부제 미포함·필수 표기 유지. 콘솔 오류0·기존 wood-pattern경고1.
- 개발 서버와 검수 브라우저 종료. 사용자 요청 생성 임시 이미지50개(13,765,162bytes) 삭제, 잔여0. 정확한 파일 경로·SHA256·검증 결과는 비이미지 임시 JSON에 기록. 원본 첨부·저장 JSON3개 해시 일치. 실제 자산·백업·디렉터리·다른 체크아웃 보존.
