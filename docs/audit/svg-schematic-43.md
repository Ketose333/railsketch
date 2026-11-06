# SVG 노선도와 흐름 중심 배치 (#43)

> 2026-10-14 조사 기록입니다. 흐름 중심 배치는 2026-11-06 #80 옥타리니어 배치로 대체됐고, 현행 규칙은 `docs/api-contract.md` #80 절이 원본입니다. SVG 출력 근거는 계속 유효합니다.

확인일: 2026-10-14. 사용자가 SVG 기반 전환을 제안하고 노선 흐름 우선 배치를 선택했다.

## 웹 확인 자료

- [W3C SVG2 Paths](https://www.w3.org/TR/SVG2/paths.html): path의 직선·곡선·원호 명령과 단일 좌표계를 확인했다.
- [W3C SVG2 Painting](https://www.w3.org/TR/SVG/latest/painting.html): stroke의 선 끝·모서리 처리를 확인했다.
- [TfL Line diagram standard Issue4](https://content.tfl.gov.uk/tfl-line-diagram-standard.pdf): 정차역 순서·방향 전환·환승 기호·글자 분리의 일반 구성 원칙을 참고한다. 기존 조사 기록은 schematic-format-37.md에 있다.
- 2026-10-15 추가 확인: [서울시 공식 서체 이용 안내](https://www.seoul.go.kr/seoul/font.do), [SIL OFL 공식 원문](https://openfontlicense.org/open-font-license-official-text/), [Pretendard v1.3.9 LICENSE](https://github.com/orioncactus/pretendard/blob/v1.3.9/LICENSE). SVG metadata에 글꼴 저작자·고정 출처·조건과 Pretendard OFL 원문을 함께 보존한다. 글꼴 바이너리는 변경하지 않으며 서울서체는 문서 표시·인쇄용으로만 내장한다.

## 적용

- SVG의 path/circle/text를 노선도 표현 기준으로 사용하고 같은 장면에서 PNG를 제공한다. 벡터 형식과 배치 품질을 각각 검수한다.
- 노선 전체의 연속 방향과 환승 접속을 먼저 정하고 역명/환승 배지를 배치한다. 원 중심만 맞추는 검수에 더해 불필요한 U형 우회·작은 차선 꺾임·노선 진행 방향 역전을 확인한다.
- RailSketch 사용자 노선색·기존 서체·출처를 유지하고 기관 지도·로고·전용 서체는 복제하지 않는다. 규격 인증을 뜻하지 않는다.
