# 서체 감사 (#63)

제목·워드마크용 display 서체로 서울남산체를, 본문 서체로 Pretendard를 쓴다. 코레일체는 공공누리 제4유형(출처표시·상업적 이용금지·변경금지)이고 무단배포가 금지되어 쓰지 않는다.

## 서울남산체

| 항목 | 내용 |
|---|---|
| 권리자 | © 서울특별시 (Font designed by Type4Design CO., LTD.) |
| 이용조건 | 공공누리 제1유형: 출처표시 ([유형 안내](https://www.kogl.or.kr/info/licenseType1.do)) |
| 공식 배포 페이지 | https://www.seoul.go.kr/seoul/font.do (2026-10-02 확인) |
| 원본 묶음 | `https://www.seoul.go.kr/upload/seoul/font/seoul_font3.zip` — 페이지의 "파일 다운로드(수동설치)" 버튼(`/seoul/seoulFont/fontDwonSeoul.do`)이 여는 주소. 50,350,440 bytes, Last-Modified 2025-04-23 |
| 원본 묶음 SHA-256 | `7ab485b98f5b1a1b05cfd04484dd49a62f856be8506223cd99e5ea1a33e400a7` |
| 사용 원본 | `seoul_font/서울남산/SeoulNamsanB.ttf` (4,153,120 bytes, SHA-256 `fa449948b17d6ff79bc786c9e4281baa62a54ec2ee42f6c4691917518574efe1`) |
| | `seoul_font/서울남산/SeoulNamsanEB.ttf` (4,121,156 bytes, SHA-256 `8dfdfcbafd332d2fe856133974eeb09415b5c213802573e134881f7e1d0d98ec`) |
| 원본 메타데이터 | name 테이블 Version 3.2.0, OS/2 fsType 4 |

공식 페이지의 저작권 안내: "서울서체는 누구나 무료로 다운로드 받아 자유롭게 사용 가능합니다. 단, 서울서체의 판매, 유상양도, 무단배포 등의 행위는 허용되지 않습니다." / "본 저작물은 공공누리 제1유형: 출처표시 조건에 따라 이용할 수 있습니다."

### 변환

글자 목록: KS X 1001 완성형 한글 2,350자(EUC-KR 0xB0A1~0xC8FE) + ASCII 인쇄 문자 95자 + 기호 38자(`·•—–…‘’“”«»→←↑↓○●□■△▲※℃°±×÷〈〉《》「」『』【】ㆍ`), 모두 2,483자.

```bash
pip install fonttools brotli          # fontTools 4.63.0, brotli 1.2.0
python make_chars.py                   # 위 글자 목록을 subset-chars.txt(UTF-8)로 저장
pyftsubset SeoulNamsanB.ttf  --text-file=subset-chars.txt --layout-features='*' --flavor=woff2 --output-file=SeoulNamsanB-ksx1001.woff2
pyftsubset SeoulNamsanEB.ttf --text-file=subset-chars.txt --layout-features='*' --flavor=woff2 --output-file=SeoulNamsanEB-ksx1001.woff2
```

`make_chars.py`의 핵심은 `bytes([hi, lo]).decode('euc-kr')`(hi 0xB0~0xC8, lo 0xA1~0xFE)로 2,350자를 만들고 위 ASCII·기호를 붙이는 것이다. 변환 뒤 두 파일 모두 2,483자 전부가 cmap에 있음을 확인했다(누락 0).

| 결과 파일 | 굵기 | 크기 | SHA-256 |
|---|---|---|---|
| `public/fonts/SeoulNamsanB-ksx1001.woff2` | 700 | 86,036 bytes | `3d88cf098c5073f5fc97a7ce8fcda1b67a0b814505ec9c576be905e82a607f76` |
| `public/fonts/SeoulNamsanEB-ksx1001.woff2` | 800 | 89,252 bytes | `5b0fa8ef877798a833ba83092ff3376d51c8c9ae802a19d681c2c73ad2abd723` |

### 사용과 표기

- `src/theme.css`의 `@font-face`(`font-display: swap`)로 `'Seoul Namsan'`을 등록하고 `--font-display: 'Seoul Namsan', var(--font-body)`로 쓴다. 부분 집합에 없는 글자는 Pretendard로 대체된다.
- 쓰는 곳: 대문 제목·카드 제목·워드마크, 출처 페이지 제목·섹션 제목, 편집기 워드마크·패널 제목·모달 제목. 본문은 Pretendard.
- 정적 HTML인 출처 페이지만 굵기 800 파일을 미리 읽는다(`<link rel="preload" as="font">`). React로 그리는 대문·편집기는 글꼴 사용이 load 이벤트 뒤여서 Chrome이 preload 미사용 경고를 내므로 미리 읽지 않는다.
- 출처 표기: 출처 페이지 "서체" 카드, `public/fonts/LICENSE-SeoulNamsan.txt`.
- `npm run verify:release`가 두 파일의 존재·WOFF2 서명(`wOF2`)·파일당 256KiB 상한과 CSS가 가리키는 `/fonts/...` 경로를 검사한다. Cloudflare Pages는 `.woff2`를 `font/woff2`로 제공해야 한다(배포 뒤 헤더 확인은 별도).

### 남은 확인 사항

- 공식 페이지(https://www.seoul.go.kr/seoul/font.do, 2026-10-02 확인)에는 웹폰트(WOFF 등) 사용을 명시적으로 허용하는 문구가 없다. 공식 문구는 "서울서체는 누구나 무료로 다운로드 받아 자유롭게 사용 가능합니다. ※ 단, 서울서체의 판매, 유상양도, 무단배포 등의 행위는 허용되지 않습니다."와 공공누리 제1유형 표시뿐이다.
- 2026-10-02 사용자 결정으로 서울남산체를 웹폰트로 사용한다. 화면 표시용 부분 집합 WOFF2만 내장하고, 글꼴 파일의 별도 배포·재사용을 허용하지 않는다고 출처 페이지 서체 카드와 `public/fonts/LICENSE-SeoulNamsan.txt`에 밝힌다. 단독 파일 배포·판매 용도로 안내하지 않으며 원본 TTF는 저장소에 넣지 않는다.
- 해석이 필요하면 서울특별시 디자인정책관 디자인정책담당관(02-2133-2193, 공식 서체 페이지에 적힌 담당 부서)에 확인한다. 웹폰트 사용이 허용되지 않는다는 답을 받으면 `@font-face`와 `public/fonts/`를 제거해 Pretendard로 되돌린다(`--font-display`가 Pretendard로 대체된다).
- 원본 fsType 4(미리보기·인쇄 내장 허용)와 name 테이블(이름·저작권·상표 문구)은 그대로 두었다.

## Pretendard

| 항목 | 내용 |
|---|---|
| 권리자 | © Kil Hyung-jin |
| 라이선스 | SIL Open Font License 1.1 (`node_modules/pretendard/package.json`의 `"license": "OFL-1.1"`) |
| 배포 | npm `pretendard` 패키지의 가변 글꼴 동적 부분 집합 CSS를 각 진입점에서 import(self-host) |
| 저장소 | https://github.com/orioncactus/pretendard |
