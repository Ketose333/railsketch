# 프로젝트 상태

마지막 갱신일: 2026-10-05

## 현재 상태

| 항목 | 상태 |
| --- | --- |
| 저장소 | 비공개 GitHub `Ketose333/railsketch` (신규 이력) |
| 공개 주소 | https://railsketch.pages.dev/ (대문 `/`, 편집기 `/editor`, 출처 `/data-sources`) |
| 배포 | Cloudflare Pages 정적 Direct Upload, 프로젝트 `railsketch`. 마지막 배포 `e1be942`(2026-10-05), 9,345파일, 건물 타일 3,065개 포함(7,200개 색인 항목). 옛 프로젝트 `railsketch-beta`는 2026-10-02 사용자 결정으로 삭제했고 호환을 중단했다. |
| 서버와 DB | 없음. 작업은 브라우저 IndexedDB 저장과 JSON 파일 교환 |
| 지도와 UI | MapLibre GL JS와 OpenFreeMap, 다크 기본과 라이트 전환, lucide 아이콘, 제목 서울남산체와 본문 Pretendard |
| 기준망 | 노선 133, 역 892, 물리 선로 11,624, `completeness:draft` |
| 도로 참고 자료 | 고정 OSM 주요도로 타일 1,351개(14.0MB), 버튼을 누를 때만 로드 |
| CI | `auto-review.yml`: 기준망 검증과 unittest, `npm run build`, `npm test`, 배포 검사 |
| 원천 파일 | 저장소 외부의 고정 PBF와 공공데이터 역 파일(해시 검사) |

## 최근 머지
- #6 방향키와 WASD 지도 이동 통일 (Closes #5). WASD를 MapLibre 방향키와 같은 방향·100px·300ms easing으로 맞추고 캡처 단계에서 버블 입력을 막아 중복 이동을 방지했다. 전체 Vitest 56파일 707 PASS·1skip, 빌드·릴리스 검사·GitHub `verify` PASS, 독립 리뷰 P1/P2/P3 잔존 0. GitHub squash `e1be942`. Cloudflare Pages Direct Upload 9,345파일 완료: [배포](https://ac019dba.railsketch.pages.dev), [기본 주소](https://railsketch.pages.dev).
- #4 검증된 운행 연결 기반 최소 환승 참고안과 지도 조작 개선 (Closes #3). 고정 OSM 운행 관계와 물리 공유 노드에서 107개 패턴·636개 승차 구간·129개 명시 환승을 생성하고, 127개 역을 지원·765개 역을 미지원으로 구분했다(`completeness:draft`). 탐색 결과는 탑승 구간별 가상노선 참고안으로 추가하며 도보 환승은 선로로 연결하지 않는다. 양 끝 정차 노드 일치 검증을 Python·릴리스·브라우저에 적용했다. 전체 테스트: Vitest 56파일 706 PASS·1skip, Python 101 PASS, 기준망·라우팅 검증·빌드·릴리스 검사 및 GitHub `verify` PASS, 독립 리뷰 P1/P2/P3 잔존 0. GitHub squash `c822b974`. Cloudflare Pages Direct Upload 9,345파일 완료: [배포](https://c2170bff.railsketch.pages.dev), [기본 주소](https://railsketch.pages.dev).
- #2 기준망 역 표시와 가상 노선 삭제 범위 정리 (Closes #1). 역 표시를 소속 선로에 투영하되 원천 좌표는 보존하고, 사용자 지정 위치와 역이 없는 끝점 등 가상 노선의 삭제 단위를 통일했다. 공통 아이콘 색상 토큰과 1·2·3호선 대문 아이콘, 편집 안내를 정리했다. 메인 `npm test`: 51파일 683 PASS·1skip, `npm run build` 및 `npm run verify:release` PASS, 독립 리뷰 P1/P2/P3 잔존 0. GitHub squash `0587c651`. Cloudflare Pages 직접 업로드 9,344파일 완료: [배포](https://161f37e1.railsketch.pages.dev), [기본 주소](https://railsketch.pages.dev).

## 원격 재구성 이전 기록

- 아래 남은 작업과 알려진 이슈에 포함된 기존 PR·이슈 번호는 원격 저장소 재구성 이전의 기록이며, 현재 GitHub 이슈나 PR을 가리키지 않을 수 있다. 현재 원격의 최신 병합은 PR #6이다.

## 남은 작업

- [ ] P1: 미귀속 선로 `unresolved` 406, `unnamed_adjacent_to_mapped` 73, `existing_line_residual` 67의 식별 근거 확보 (#11)
- [ ] P1: 공식 좌표 이상과 OSM 출처 123개 시설의 공식 좌표 대조 (#11)
- [ ] P2: 공식 원장 전수 대조 → 증거 충족 시 `completeness: reviewed` 전환 (#11)
- [ ] P2: 주포역 좌표와 선형, 합덕역 공식 대표좌표 확인. 조건부 9호선 추가연장은 근거 확보 전 공개 원장 제외 (#11)
- [ ] P2: 정적 배포 CSP와 보안 헤더의 지도 호환성 검증 (#54)
- [ ] P2: 경로 탐색과 기존 및 신설 역 공통 교통 효과 분석 설계 (#14). 관측값과 모델 검증 전 절대 인원 예측 금지
- [ ] P3: App의 색상 세션 reset과 도로 apply 경로 통합 테스트, 25타일 4MiB 상수를 배포 검사와 런타임에 단일 정의
- [ ] P3: #72 후속: 이미지 내보내기 컨테이너 크기와 fitBounds 여백이 소수 CSS 크기라 구도가 최대 1px 어긋날 수 있음(역 위치는 일치)
- [ ] P3: #71 후속: 강하게 기울인 지도에서 굽은 선 근처 클릭 시 화면상 가까운 선에 붙지 않고 연장될 수 있음(판정점을 화면 최근접점으로)
- [ ] P3: 편집기 개선(저장 시 undo 이력 유지, 이름 입력 undo 병합, 경고 목록 상한)

- [x] #86 고정 PBF 기준망·미귀속·증거 감사 재생성 완료. 미귀속 6,337개, 근거 대기 546개이며 최종 소유 선로와 보정 적용·절단 근거를 엄격 검증한다.
- [ ] P2: 호남선 흑석리~계룡 범위 밖 구간: 철도 추출 범위 남쪽 경계 확장 재생성
- [ ] P2: 대전 1호선 노선색 지정 원문 확인 후 공식색 전환(현재 대전교통공사 CI 녹색 준용)

## 알려진 이슈

| 이슈 | 영향 | 처리 계획 |
| --- | --- | --- |
| 기준망 전수성 draft | 노선, 역, 선로 누락 가능성 | #11 후속 감사, 화면에 조사 중 표시 |
| KTDB GIS와 GTFS 재배포 조건 미확인 | 공개 기준망에 직접 포함 불가 | OSM과 공공데이터 대안 사용 |
| 계획 및 구상 노선의 정확한 좌표 부재 | 선형이 개략 위치에 그칠 수 있음 | 미확정 항목은 `geometry:null` 유지 |
| 완료 작업 백업 | 일부 완료 작업의 로컬 체크아웃과 통합 커밋 백업이 남아 있음 | 필요한 변경과 커밋을 확인한 뒤 작업 폴더를 정리 |
| 건물 타일 미포함 | 공개 배포본의 건물 교차는 `판정 불가` | 필요 시 고정 원천으로 재생성해 포함 |
| 서울남산체 웹폰트 | 서울시 공식 페이지에 웹폰트 허용 문구가 없음 | 2026-10-02 사용자 결정으로 사용. 상세는 `docs/audit/fonts.md` |
| Windows 로컬 빌드 | 다른 프로세스가 `dist`를 동시에 쓰면 vite가 ENOTEMPTY로 실패 | 동시 빌드 금지, 실패 시 `dist` 삭제 후 재빌드 |
| 수요 예측 모형 미검증 | 절대 인원수 제공 불가 | O/D와 관측값으로 검증 후 제공 |
