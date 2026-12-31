"""Curated rail line ledger within the coverage (source of rail-lines.json).

Every entry cites an official page or dataset that was opened and read on
VERIFIED_AT. `sourceDate` is the publisher's own date (dataset reference date,
press-release date or page 기준일); unknown dates stay None. Planned lines never
receive geometry here. Operating lines get `trackSegmentIds` from
`route_mapping.py`; the `match` key below says how (OSM route relations for a
passenger service, OSM way `name` tags for a named railway facility).
"""

from opened_services import BUSAN_OPENING, DONGHAE_EXTENSION_WAYS, DONGHAE_OPENING

VERIFIED_AT = "2026-09-29"

# --- official sources (all opened on VERIFIED_AT) ---------------------------------
KR = "국가철도공단"
DATA_GO = "https://www.data.go.kr/data/{}/fileData.do"
SEOUL_METRO_XY = (DATA_GO.format(15099316), "서울교통공사", "2025-08-14")
INCHEON_METRO_XY = (DATA_GO.format(15083751), "인천교통공사", "2026-06-30")
KORAIL_METRO_LINES = ("https://info.korail.com/info/contents.do?key=1446", "한국철도공사", "2025-01-01")
KR_STATIONS = (DATA_GO.format(15067652), KR, "2025-07-11")
AIRPORT_MAGLEV_SOURCE = ("https://www.airport.kr/ap_ko/985/subview.do", "인천국제공항공사", None)
# 정책브리핑 국토교통부 기사: 수서~동탄 4개 역 중 수서·성남·동탄 정차, 구성은 6월 말 개통 예정.
GTX_A_SUSEO_DONGTAN_STOPS = ("https://www.korea.kr/news/policyNewsView.do?newsId=148927267", "국토교통부", "2024-03-21")
PLAN4 = ("https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95085720", "국토교통부", "2021-06-29")
GTX2024 = ("https://www.molit.go.kr/2024plan_traffic/news/bodo_2.pdf", "국토교통부", "2024-01-25")
MOLIT2026 = ("https://www.molit.go.kr/2026plan/sub5_public.html", "국토교통부", "2025-12-12")
KR_REGIONAL = ("https://www.kr.or.kr/sub/info.do?m=05010402", KR, None)
KR_CONVENTIONAL = ("https://www.kr.or.kr/sub/info.do?m=05010302", KR, None)
KR_HIGH_SPEED = ("https://www.kr.or.kr/sub/info.do?m=05010202", KR, None)
SEOUL_NET3 = ("https://www.seoul.go.kr/news/news_report.do?nttNo=462746", "서울특별시", "2026-07-28")
SEOUL_NET3_LINES = ("https://www.seoul.go.kr/news/news_report.do?nttNo=459504", "서울특별시", "2026-06-10")
KTDB_FACILITIES = ("https://www.ktdb.go.kr/DATA/pblcte/20250805092141083.pdf", "한국교통연구원 국가교통DB", None)
DAEJEON_METRO = ("https://www.djtc.kr/kor/index.do", "대전교통공사", None)
GWANGJU_METRO = ("https://www.grtc.co.kr/cyber?timetable=07", "광주교통공사", None)
DAEGU_METRO = ("https://openapi.kric.go.kr/rips/M_01_01/detail.do?id=213", "대구교통공사(철도산업정보센터)", "2026-02-05")
DAEGYEONG = ("https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=23875", "한국철도공사", "2024-12-13")
KORAIL_OPERATING_LINES = ("https://info.korail.com/info/contents.do?key=1612", "한국철도공사", "2025-01-01")
BUSAN_METRO = ("https://www2.humetro.busan.kr/homepage/default/page/subLocation.do?menu_no=10010101", "부산교통공사", None)
BUSAN_GIMHAE = ("https://www.bglrt.com/00215.web", "부산김해경전철", None)
GYEONGGI_NET2 = ("https://gnews.gg.go.kr/news/news_detail.do?SchMonth=&SchYear=&number=202601091129534156C048&page=1&s_code=C400", "경기도", "2026-01-09")
INCHEON_NET2 = ("https://www.incheon.go.kr/IC010205/view?curPage=88&repSeq=DOM_0000000014168594", "인천광역시", "2026-02-13")
SEOUL_NET2_CHANGE = ("https://news.seoul.go.kr/traffic/archives/516245", "서울특별시", "2026-02-19")
SEOUL_NET2_LIST = ("https://mediahub.seoul.go.kr/archives/2014732", "서울특별시", "2025-06-10")
SEOUL_NET2_NOTICE = ("https://news.seoul.go.kr/traffic/files/2021/07/60ed2d62a73fd5.44893818.pdf", "국토교통부", "2020-11-17")


def kr_xy(dataset_id: int, date: str) -> tuple:
    return (DATA_GO.format(dataset_id), KR, date)


def rel(**rule) -> dict:
    return {"method": "route_relation", **rule}


def ways(*names: str, ref: str | None = None) -> dict:
    rule = {"method": "way_name", "names": list(names)}
    if ref is not None:
        rule["ref"] = ref
    return rule


def line(id, name, mode, status, source, note, match=None, verified_at=VERIFIED_AT):
    url, org, date = source
    return {
        "id": id, "name": name, "mode": mode, "status": status, "geometry": None,
        "trackSegmentIds": [], "geometryQuality": "unknown", "sourceName": org,
        "sourceUrl": url, "sourceDate": date, "verifiedAt": verified_at, "note": note,
        "_match": match,
        "kind": "service" if match and match["method"] == "route_relation" else "infrastructure",
    }


OP = "operating"
LEDGER = [
    # ---------------- operating passenger services (OSM route relations) ----------------
    line("seoul-metro-1", "수도권 전철 1호선", "urban", OP, kr_xy(15041300, "2026-06-30"),
         "국가철도공단 역위치 자료(코레일 구간)와 서울교통공사 좌표(서울역~청량리)로 운영 확인. 경부·경인·경원·장항선 시설을 공유.",
         rel(ref="1", prefixes=["수도권 전철 1호선"]), verified_at="2026-12-31"),
    line("seoul-metro-2", "서울 지하철 2호선", "urban", OP, kr_xy(15041301, "2025-12-30"),
         "국가철도공단 역위치 자료로 운영 확인. 성수·신정지선 포함.",
         rel(ref="2", prefixes=["서울 지하철 2호선"]), verified_at="2026-12-31"),
    line("seoul-metro-3", "수도권 전철 3호선", "urban", OP, kr_xy(15041302, "2026-06-30"),
         "국가철도공단 역위치 자료로 운영 확인. 일산선(대화~지축) 시설 포함.",
         rel(ref="3", prefixes=["수도권 전철 3호선", "서울 지하철 3호선"]), verified_at="2026-12-31"),
    line("seoul-metro-4", "수도권 전철 4호선", "urban", OP, kr_xy(15041303, "2026-06-30"),
         "국가철도공단 역위치 자료로 운영 확인. 진접선·과천선·안산선 구간 포함.",
         rel(ref="4", prefixes=["수도권 전철 4호선"]), verified_at="2026-12-31"),
    line("seoul-metro-5", "서울 지하철 5호선", "urban", OP, kr_xy(15041304, "2026-06-30"),
         "국가철도공단 역위치 자료로 운영 확인. 하남선·마천지선 포함.",
         rel(ref="5", prefixes=["서울 지하철 5호선"]), verified_at="2026-12-31"),
    line("seoul-metro-6", "서울 지하철 6호선", "urban", OP, kr_xy(15041305, "2026-06-30"),
         "국가철도공단 역위치 자료로 운영 확인. 응암순환 구간 포함.",
         rel(ref="6", prefixes=["서울 지하철 6호선"]), verified_at="2026-12-31"),
    line("seoul-metro-7", "서울 지하철 7호선", "urban", OP, kr_xy(15041306, "2026-06-30"),
         "국가철도공단 역위치 자료와 인천교통공사 좌표로 운영 확인(장암~석남).",
         rel(ref="7", prefixes=["서울 지하철 7호선"]), verified_at="2026-12-31"),
    line("seoul-metro-8", "서울 지하철 8호선", "urban", OP, SEOUL_METRO_XY,
         "서울교통공사 좌표로 운영 확인. 별내선(암사~별내) 구간은 국가철도공단 수도권8호선 역위치 자료로 대조.",
         rel(ref="8", prefixes=["서울 지하철 8호선"]), verified_at="2026-12-31"),
    line("seoul-metro-9", "서울 지하철 9호선", "urban", OP, kr_xy(15041335, "2026-06-30"),
         "국가철도공단 역위치 자료로 운영 확인(개화~중앙보훈병원). 4단계 연장은 별도 공사 중 항목.",
         rel(ref="9", prefixes=["서울 지하철 9호선"]), verified_at="2026-12-31"),
    line("korail-suin-bundang", "수도권 전철 수인·분당선", "urban", OP, kr_xy(15041333, "2026-06-30"),
         "국가철도공단 분당선·수인선 역위치 자료(두 자료 파일이 동일)로 운영 확인(청량리~인천).",
         rel(ref="수인·분당", prefixes=["수인·분당선"]), verified_at="2026-12-31"),
    line("shinbundang", "신분당선", "regional", OP, kr_xy(15041337, "2026-06-30"),
         "국가철도공단 역위치 자료로 운영 확인(신사~광교).",
         rel(ref="신분당", prefixes=["수도권 전철 신분당선", "신분당선:"]), verified_at="2026-12-31"),
    line("korail-gyeongui-jungang-main", "경의·중앙선 (문산~용문·지평)", "regional", OP, kr_xy(15041487, "2025-06-30"),
         "국가철도공단 경의중앙선 역위치 자료로 운영 확인. 서울역 발착 계통은 별도 항목.",
         rel(ref="경의·중앙", prefixes=["경의·중앙선"], exclude_name="서울역")),
    line("korail-gyeongui-seoul-branch", "경의선 서울역 지선 (서울역~문산)", "regional", OP, KORAIL_METRO_LINES,
         "코레일 광역철도 운영노선 표의 경의선(서울~도라산)으로 확인. OSM에서 이름에 서울역이 있는 경의·중앙선 계통만 연결.",
         rel(ref="경의·중앙", prefixes=["경의·중앙선"], require_name="서울역")),
    line("korail-gyeongchun", "수도권 전철 경춘선", "regional", OP, kr_xy(15041483, "2026-06-30"),
         "국가철도공단 경춘선 역위치 자료로 운영 확인(상봉·광운대·청량리~춘천). 춘천 등 도 경계 밖 운행 구간 포함.",
         rel(ref="경춘", prefixes=["수도권 전철 경춘선"]), verified_at="2026-12-31"),
    line("korail-gyeonggang", "수도권 전철 경강선 (판교~여주)", "regional", OP, kr_xy(15041486, "2026-06-30"),
         "국가철도공단 경강선 역위치 자료로 운영 확인.",
         rel(ref="경강", prefixes=["수도권 전철 경강선"]), verified_at="2026-12-31"),
    line("korail-seohae", "수도권 전철 서해선 (일산~원시)", "regional", OP,
         ("https://info.korail.com/info/selectBbsNttView.do?key=911&bbsNo=199&nttNo=19481", "한국철도공사", "2023-08-21"),
         "코레일 보도자료로 일산 연장 운행 확인. 원시~서화성 연결 구간은 별도 공사 중 항목이고, 서화성~홍성은 수도권 전철이 아닌 일반열차 운행이라 범위 확장 근거가 아님.",
         rel(ref="서해", prefixes=["수도권 전철 서해선"])),
    line("arex-airport-railroad", "공항철도", "regional", OP, kr_xy(15041331, "2026-06-30"),
         "국가철도공단 공항철도 역위치 자료로 운영 확인(서울역~인천공항2터미널). 일반·직통열차 relation을 함께 연결.",
         rel(ref=["공항철도", "AREX"], prefixes=["인천국제공항철도"]), verified_at="2026-12-31"),
    line("incheon-airport-maglev", "인천공항 자기부상철도", "urban", OP, AIRPORT_MAGLEV_SOURCE,
         "공항공사 운영 안내의 6역을 확인. 고정 OSM AM 양방향 route relation의 운용 선로를 연결. 역 좌표는 국가철도공단 자기부상 역위치(15041332), 표시명은 공항공사 안내. 공항철도 승강장과 별도 시설.",
         rel(ref="AM", prefixes=["인천공항 자기부상철도"],
             additionalWayNames=["인천공항 자기부상철도"]), verified_at="2026-09-30"),
    line("incheon-metro-1", "인천 도시철도 1호선", "urban", OP, INCHEON_METRO_XY,
         "인천교통공사 도시철도역사정보로 운영 확인(검단호수공원~송도달빛축제공원).",
         rel(ref="인천1", prefixes=["인천 도시철도 1호선"]), verified_at="2026-12-31"),
    line("incheon-metro-2", "인천 도시철도 2호선", "urban", OP, INCHEON_METRO_XY,
         "인천교통공사 도시철도역사정보로 운영 확인(검단오류~운연).",
         rel(ref="I2", prefixes=["인천 도시철도 2호선"]), verified_at="2026-12-31"),
    line("ui-sinseol", "우이신설선", "urban", OP, kr_xy(15041324, "2026-06-30"),
         "국가철도공단 우이신설 역위치 자료(역 목록만 있고 좌표 없음)로 운영 확인. 역 좌표는 OSM.",
         rel(prefixes=["우이신설선"]), verified_at="2026-12-31"),
    line("sillim", "신림선", "urban", OP, ("https://mediahub.seoul.go.kr/archives/2004658", "서울특별시", "2022-05-24"),
         "서울시 내 손안에 서울 개통 안내(샛강~관악산)로 운영 확인. 공식 역 좌표 자료를 찾지 못해 역은 OSM 좌표.",
         rel(prefixes=["서울 경전철 신림선", "신림선:"])),
    line("uijeongbu-lrt", "의정부경전철", "urban", OP, kr_xy(15041325, "2026-06-30"),
         "국가철도공단 의정부경전철 역위치 자료로 운영 확인.",
         rel(prefixes=["의정부경전철"]), verified_at="2026-12-31"),
    line("yongin-everline", "용인경전철 (에버라인)", "urban", OP, kr_xy(15041326, "2026-06-30"),
         "국가철도공단 에버라인 역위치 자료로 운영 확인.",
         rel(prefixes=["용인 경전철"]), verified_at="2026-12-31"),
    line("gimpo-goldline", "김포골드라인", "urban", OP, GTX2024,
         "국토교통부 2024-01-25 교통 분야 3대 혁신 전략의 김포골드라인 차량 증편 대책으로 운영 확인. 공식 역 좌표 자료를 찾지 못해 역은 OSM 좌표.",
         rel(prefixes=["김포 골드라인"])),
    line("gtx-a-north", "GTX-A 운정중앙~서울역", "regional", OP,
         ("https://www.molit.go.kr/USR/NEWS/dtl.jsp?id=95090469&lcmspage=70", "국토교통부", "2024-12-11"),
         "국토교통부 개통 발표로 운영 확인. 서울역~수서 연결은 별도 공사 중 항목.",
         rel(ref="GTX-A", prefixes=["수도권 광역급행철도 A선"], require_name=["서울역", "운정"])),
    line("gtx-a-suseo-dongtan", "GTX-A 수서~동탄", "regional", OP,
         ("https://www.korea.kr/news/policyNewsView.do?newsId=148927267", "국토교통부(대한민국 정책브리핑)", "2024-03-21"),
         "정책브리핑 2024-03-21 기사: 3월 30일 수서~동탄 개통·요금 확정.",
         rel(ref="GTX-A", prefixes=["수도권 광역급행철도 A선"], require_name=["수서", "동탄"])),
    line("korail-ktx-gyeongbu-seoul", "서울역 출발 KTX 경부 계통", "high_speed", OP,
         ("https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&integrDeptCode=&key=911&nttNo=26772&pageIndex=9&searchCnd=all&searchCtgry=&searchKrwd=", "한국철도공사", "2026-05-26"),
         "고속열차 서비스이며 시설(경부고속선·경부선)과 구분. OSM 경부선 KTX 서울역 발 relation만 연결.",
         rel(prefixes=["경부선 KTX: 서울"])),
    # ---------------- operating railway facilities (OSM way name tags) ----------------
    line("korail-gyeongbu", "경부선", "conventional", OP, KORAIL_METRO_LINES,
         "코레일 광역철도 운영노선 표(경부선 서울~천안)로 운영 확인. 전국 고정 PBF의 운용 시설을 수록한다.",
         ways("경부선", "경부본선")),
    line("korail-gyeongin-line", "경인선", "conventional", OP, KORAIL_METRO_LINES,
         "코레일 광역철도 운영노선 표(경인선 구로~인천)로 운영 확인.", ways("경인선")),
    line("korail-gyeongwon-line", "경원선", "conventional", OP, KORAIL_METRO_LINES,
         "경원선 물리 시설을 백마고지까지 수록. 국가교통DB 철도망 원장의 용산~백마고지와 대조. 연천~백마고지 여객 운행은 2019년 중단되어 운행계통 연결을 만들지 않는다.", ways("경원선", "경원본선")),
    line("korail-gyeongui-line", "경의선", "conventional", OP, KORAIL_METRO_LINES,
         "코레일 광역철도 운영노선 표(경의선 서울~도라산)로 운영 확인.", ways("경의선", "경의본선")),
    line("korail-jungang-line", "중앙선", "conventional", OP, KORAIL_METRO_LINES,
         "코레일 광역철도 운영노선 표(중앙선 용산~지평)로 운영 확인. 전국 고정 PBF의 운용 시설을 수록한다.", ways("중앙선")),
    line("korail-gyeongchun-line", "경춘선", "conventional", OP, KORAIL_METRO_LINES,
         "코레일 광역철도 운영노선 표(경춘선 망우~춘천)로 운영 확인.", ways("경춘선")),
    line("korail-janghang-line", "장항선", "conventional", OP, KORAIL_METRO_LINES,
         "코레일 광역철도 운영노선 표(장항선 천안~신창)로 운영 확인. 국가철도공단 일반철도 주요사업현황(https://www.kr.or.kr/sub/info.do?m=05010302)의 신창~홍성 2024-11-01 개통도 대조. 전국 고정 PBF의 운용 시설을 수록한다.", ways("장항선")),
    line("korail-chungbuk-line", "충북선", "conventional", OP, KR_STATIONS,
         "국가철도공단 철도역 정보의 관련노선 `충북선`으로 운영 확인. 전국 고정 PBF의 소속 시설 선로와 교차검증한 역을 수록한다.", ways("충북선"), verified_at="2026-09-30"),
    line("korail-gyooe-line", "교외선", "conventional", OP,
         ("https://www.korea.kr/news/policyNewsView.do?newsId=148938415", "국토교통부(대한민국 정책브리핑)", "2025-01-09"),
         "정책브리핑 기사로 2025-01-11 대곡~의정부 운행 재개 확인.", ways("교외선")),
    line("korail-seohae-line", "서해선 (시설)", "conventional", OP,
         ("https://www.korea.kr/news/policyNewsView.do?newsId=148935758", "국토교통부(대한민국 정책브리핑)", "2024-11-01"),
         "정책브리핑 기사로 2024-11 서화성~홍성 개통(ITX-마음) 확인. 수도권 전철 서해선과 시설을 공유하며 전국 고정 PBF의 운용 시설을 수록한다.",
         ways("서해선")),
    line("korail-jungbunaeryuk-line", "중부내륙선 (시설)", "conventional", OP,
         ("https://info.korail.com/info/contents.do?key=1612", "한국철도공사", None),
         "코레일 일반선 운영노선 표의 부발~문경. 고정 OSM의 동명 운용 시설을 전국 범위로 수록한다.", ways("중부내륙선")),
    line("korail-honam-line", "호남선", "conventional", OP, KTDB_FACILITIES,
         "국가교통DB 원장의 대전조차장~목포 시설. 전국 고정 PBF의 호남선 운용 시설을 수록한다. 충청권 광역철도 1단계의 기존선 활용 대상이며 해당 사업은 별도 공사 중 항목.", ways("호남선", "호남본선"), verified_at="2026-10-05"),
    line("daejeon-metro-1", "대전 도시철도 1호선", "urban", OP, DAEJEON_METRO,
         "대전교통공사 공식 노선도·역 검색의 판암~반석 22역으로 운영 확인. 역 좌표와 선로는 고정 OSM route relation에서 추출하며 코레일 대전역과 별도 시설.",
         rel(ref="1", prefixes=["대전 도시철도 1호선", "대전 지하철 1호선"]), verified_at="2026-10-03"),
    line("gwangju-metro-1", "광주 도시철도 1호선", "urban", OP, GWANGJU_METRO,
         "광주교통공사 사이버스테이션의 녹동~평동 운영 노선. 좌표·선로는 고정 OSM 관계 13463724/13463725의 정차점·선로이며 공식 좌표로 표시하지 않는다.",
         rel(ref="1", prefixes=["광주 도시철도 1호선"]), verified_at="2026-10-05"),
    *[line(f"daegu-metro-{n}", f"대구 도시철도 {n}호선", "urban", OP, DAEGU_METRO,
           "대구교통공사 제공 KRIC 역위치 자료의 운영 노선. 해당 자료의 재배포 조건은 미확인이라 좌표는 사용하지 않고 고정 OSM 운행 관계의 정차점·선로를 사용한다. "
           + ("1호선 하양 연장(2024-12-21 개통)은 고정 OSM 관계에 포함된다." if n == 1 else ""),
           rel(ref=str(n), prefixes=[f"대구 도시철도 {n}호선"]), verified_at="2026-10-05") for n in (1, 2, 3)],
    line("korail-daegyeong", "대경선", "regional", OP, DAEGYEONG,
         "코레일 2024-12-13 발표로 구미~경산 운행계통을 확인. 북삼역은 2026-02-28 개통(철도산업정보센터 철도연표)이며 고정 OSM 운행 관계 18418132/18505697의 8개 정차점에 포함된다. 경부선 시설과 별도 운행계통이다.",
         rel(ref="대경", prefixes=["대경선:"]), verified_at="2026-10-05"),
    *[line(f"busan-metro-{n}", f"부산 도시철도 {n}호선", "urban", OP, BUSAN_METRO,
           "부산교통공사 공식 노선도의 운영 노선. 좌표·선로는 도시명과 번호를 함께 확인한 고정 OSM 양방향 운행 관계에서 추출하며 기관의 공식 좌표라고 표시하지 않는다."
           + (" 양산~양산중앙 연장은 양산선과 함께 2026-12-31부터 운행한다." if n == 2 else ""),
           rel(ref=str(n), prefixes=[f"부산 도시철도 {n}호선"]), verified_at="2026-12-31" if n == 2 else "2026-10-05") for n in (1, 2, 3, 4)],
    line("busan-gimhae-lrt", "부산김해경전철", "urban", OP, BUSAN_GIMHAE,
         "운영사 공식 노선도의 사상~가야대 21역. 고정 OSM 양방향 관계 2204611/7705729의 정차점·운용 선로를 사용한다.",
         rel(ref="BGL", prefixes=["부산김해경전철:"]), verified_at="2026-10-05"),
    line("yangsan-line", "양산선", "urban", OP, BUSAN_OPENING,
         "부산교통공사 노선도의 노포~북정 7역. 2026-12-31 첫차부터 영업 운행하며 노포에서 부산 1호선, 양산중앙에서 2호선과 만난다. 고정 OSM 관계 22229679/22229684는 개통 전날 추출본이라 `construction:route` 표기이며, 운용 선로·정차점은 그 관계에서 가져온다.",
         rel(ref="양산선", prefixes=["양산 밸리라인"]), verified_at="2026-12-31"),
    line("korail-donghae-metro", "동해선 광역전철", "regional", OP, DONGHAE_OPENING,
         "공단 2026-12-30 보도자료의 부전~북울산 운영 구간. 태화강~북울산 9.7km는 2026-12-31부터 정식 운행한다. 태화강까지는 고정 OSM 관계 6708903/8272971의 운용 선로·정차점을, 연장 구간은 그 관계가 아직 담지 않아 고정 OSM의 동해선 본선 선로와 북울산역 노드를 사용한다. 시설 동해선과 별도 계통이다.",
         rel(ref="동해", prefixes=["동해선 광역전철:"]), verified_at="2026-12-31"),
    *[line(line_id, name, "conventional", OP, KORAIL_OPERATING_LINES,
           "코레일 2025-01-01 기준 일반선 운영표로 운영 확인. 고정 OSM의 시설명과 정확히 일치하는 운용 선로를 전국 범위로 수록한다.",
           ways(*osm_names), verified_at="2026-10-05")
      for line_id, name, osm_names in (
          ("korail-jeolla-line", "전라선", ("전라선",)),
          ("korail-gyeongjeon-line", "경전선", ("경전선",)),
          ("korail-donghae-line", "동해선", ("동해선", "동해본선")),
          ("korail-yeongdong-line", "영동선", ("영동선", "영동본선")),
          ("korail-taebaek-line", "태백선", ("태백선", "태백본선")),
          ("korail-gyeongbuk-line", "경북선", ("경북선",)),
      )],
    line("korail-daegu-line", "대구선", "conventional", OP, KTDB_FACILITIES,
         "국가교통DB 시설 원장과 고정 OSM의 대구선 ref=30210 운용 선로를 대조. 폐선 관계 2827100과 구 대구선은 제외한다.",
         ways("대구선", ref="30210"), verified_at="2026-10-05"),
    line("korail-gwangju-line", "광주선", "conventional", OP, KTDB_FACILITIES,
         "국가교통DB 시설 원장과 고정 OSM의 광주선 ref=30704 운용 선로를 대조. 광주~광주송정 셔틀 운행계통 및 호남선 시설과 구별한다.",
         ways("광주선", ref="30704"), verified_at="2026-10-05"),
    line("kr-honam-high-speed", "호남고속선", "high_speed", OP, KORAIL_OPERATING_LINES,
         "코레일 2025-01-01 운영표의 오송~광주송정 호남고속본선. 고정 OSM 시설명 호남고속선의 전국 운용 선로를 수록하며 일반선 호남선 및 KTX 운행계통과 구별한다.",
         ways("호남고속선"), verified_at="2026-10-05"),
    line("korail-jeongseon-line", "정선선", "conventional", OP,
         ("https://www.korail.com/biz/notice/noticeList/24404", "한국철도공사", "2026-04-30"),
         "코레일 공지: 정선선 민둥산~아우라지 정선아리랑열차 2026-05-22 운행 재개. 기존 미운행 상태를 그대로 쓰지 않고 고정 OSM 정선선 ref31502의 운용 시설만 표시한다.",
         ways("정선선", ref="31502"), verified_at="2026-10-05"),
    line("kr-mokpo-boseong-line", "목포보성선", "conventional", OP,
         ("https://www.molit.go.kr/USR/NEWS/dtl.jsp?id=95091246&lcmspage=1", "국토교통부", "2025-09-23"),
         "국토부 발표: 보성~목포 철도 2025-09-27 개통. 고정 OSM 목포보성선 ref30711 운용 시설이며 경전선 기존 시설과 구별한다.",
         ways("목포보성선", ref="30711"), verified_at="2026-10-05"),
    line("korail-jinhae-line", "진해선 (시설)", "conventional", OP, KTDB_FACILITIES,
         "국가교통DB 시설 원장 및 고정 OSM 진해선 ref30701 운용 railway=rail 선로. 시설 존재를 표시하며 정기 여객열차 운행계통은 공식 확인하지 못해 만들지 않는다.",
         ways("진해선", ref="30701"), verified_at="2026-10-05"),
    *[line(ident, f"{name} (시설)", "conventional", OP, KTDB_FACILITIES,
           f"국가교통DB 시설 원장의 {section}. 고정 OSM의 정확한 시설명·ref 운용 선로를 수록하며 독립 여객 운행계통을 추정하지 않는다.",
           ways(name, ref=ref), verified_at="2026-10-05")
      for ident, name, ref, section in (
          ("korail-gaya-line", "가야선", "30212", "사상~범일"),
          ("korail-bujeon-line", "부전선", "31102", "가야~부전"),
          ("korail-mijeon-line", "미전선", "30211", "미전~낙동강"),
          ("korail-daejeon-line", "대전선", "30209", "대전~서대전"),
          ("korail-mangu-line", "망우선", "20301", "망우~광운대"),
          ("korail-hambaek-line", "함백선", "31501", "예미~조동"),
          ("korail-samcheok-line", "삼척선", "31301", "동해~삼척"),
      )],
    line("korail-gangneung-line", "경강선 (강릉선·원주~강릉)", "conventional", OP,
         ("https://info.korail.com/info/contents.do?key=1612", "한국철도공사", None),
         "코레일 일반선 운영선 원장은 경강선(강릉선) 원주~강릉과 경강선 성남~여주를 별도 기재. OSM 경강선 ref=201의 운용 시설을 전국 범위로 수록한다.",
         ways("경강선", ref="201"), verified_at="2026-09-30"),
    line("kr-pyeongtaek-line", "평택선 (안중~평택)", "conventional", OP,
         ("https://www.kr.or.kr/sub/info.do?m=060312", "국가철도공단", None),
         "공단 2024년도 주요경영성과에서 안중~평택 개통을 확인. 전국 고정 PBF의 운용 시설을 수록한다.", ways("평택선")),
    line("kr-gyeongbu-high-speed", "경부고속선", "high_speed", OP, KR_STATIONS,
         "국가철도공단 철도역 정보의 관련노선 `경부선(고속)`으로 운영 확인. 전국 고정 PBF의 운용 시설을 수록한다.", ways("경부고속선")),
    line("sr-suseo-pyeongtaek-high-speed", "수서평택고속선", "high_speed", OP, MOLIT2026,
         "국토교통부 2026 업무계획의 수서발 KTX·SRT 교차운행 계획으로 운영 확인.", ways("수서평택고속선")),
    # ---------------- construction ----------------
    line("chungcheong-regional-phase-1", "충청권 광역철도 1단계 (계룡~신탄진)", "regional", "construction", KR_REGIONAL,
         "국가철도공단 현황: 경부·호남선 계룡~신탄진 35.4km 기존선 활용. 기존역 6개·신설역 6개, 노반공사 및 후속 분야 설계 계속, 공정률 34.2%('26.9월 기준), 사업기간 2016~2029. 개통 운행계통으로 처리하지 않는다.", verified_at="2026-12-31"),
    line("gtx-a-seoul-south-link", "GTX-A 서울역~수서 연결(삼성역 포함)", "regional", "construction", KR_REGIONAL,
         "국가철도공단 주요사업현황('26.9월 기준 공정률 99.9%, 삼성역 개통 후속공사). 국토부 2026 업무계획은 '26년 삼성역 무정차 통과, '28년 완전 개통을 명시. 확인일 기준 개통 공식 확인 못함.", verified_at="2026-12-31"),
    line("gtx-b-seoul", "GTX-B 인천대입구~마석", "regional", "construction", MOLIT2026,
         "국토교통부 2026 업무계획: '25.8 착공('31 개통). 국가철도공단 공정률 9.5%('26.9월 기준). id는 서울역 파일럿 시기 이름을 유지.", verified_at="2026-12-31"),
    line("gtx-c", "GTX-C 덕정~수원", "regional", "construction",
         ("https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95092420", "국토교통부", "2026-09-14"),
         "국토교통부 2026-09-14 보도자료가 9월 15일 착공을 명시. 구간별 실제 공정은 별도 확인 필요."),
    line("sinansan-phase-1", "신안산선 (안산·시흥~여의도)", "regional", "construction", KR_REGIONAL,
         "국가철도공단 주요사업현황: 공정률 74.73%('26.9월 기준), 사업기간 2016~2026년. 송산~원시(서해선 단절 구간) 포함.", verified_at="2026-12-31"),
    line("wolgot-pangyo", "월곶~판교 복선전철", "regional", "construction", KR_CONVENTIONAL,
         "국가철도공단 주요사업현황: 노반공사 계속, 공정률 20.5%('26.9월 기준).", verified_at="2026-12-31"),
    line("suseo-gwangju", "수서~광주 복선전철", "conventional", "construction", KR_CONVENTIONAL,
         "국가철도공단 주요사업현황: '26.04 제2·3공구 우선착공구간 공사 추진, 공정률 6.1%('26.9월 기준). 수서~광주 사업 구간을 조사하며 정확한 선형이 없으면 표시하지 않는다.", verified_at="2026-12-31"),
    line("cheonan-cheongju-airport-double-track", "천안~청주공항 복선전철", "conventional", "construction", KR_CONVENTIONAL,
         "국가철도공단 주요사업현황: '26.02 노반공사 착공, 공정률 7.8%('26.9월 기준). 기존 경부선·충북선 활용과 오근장~청주공항 등 개량을 포함하지만 정확한 신설·개량 선형은 확인되지 않아 미표시.", verified_at="2026-12-31"),
    line("yeoju-wonju", "여주~원주 복선전철", "conventional", "construction", KR_CONVENTIONAL,
         "국가철도공단 주요사업현황: 여주~서원주 노반공사 계속, 공정률 25.4%('26.9월 기준). 여주~서원주 사업 구간을 조사하며 정확한 선형이 없으면 표시하지 않는다.", verified_at="2026-12-31"),
    line("indeogwon-dongtan", "인덕원~동탄 복선전철", "regional", "construction", KR_CONVENTIONAL,
         "국가철도공단 주요사업현황: 노반공사 계속, 공정률 20.4%('26.9월 기준).", verified_at="2026-12-31"),
    line("incheon-ktx-link", "인천발 KTX (어천 연결선)", "high_speed", "construction", KR_HIGH_SPEED,
         "국가철도공단 주요사업현황: 공사 계속, 공정률 86.0%('26.9월 기준). 수인선 어천역~경부고속선 연결선.", verified_at="2026-12-31"),
    line("dongbuk-line", "동북선 (왕십리~상계)", "urban", "construction",
         ("https://cis.seoul.go.kr/TotalAlimi_new/PopInfo.action?cmd=info1&pjt_cd=1112018081798", "서울특별시 건설알림이", None),
         "서울시 건설알림이 1공구 공사개요: 착공 2021-07-15, 준공 예정 2027-11-11, 공정 실적 85.36%(확인일 조회).", verified_at="2026-12-31"),
    line("wirye-tram", "위례선 (트램)", "urban", "construction",
         ("https://mediahub.seoul.go.kr/archives/2016896", "서울특별시", "2026-01-26"),
         "서울시 2026-01-26 안내: 2월부터 8월까지 본선 시운전. 확인일 기준 영업 개통은 공식 확인 못함.", verified_at="2026-12-31"),
    line("seoul-metro-9-phase-4", "9호선 4단계 연장 (중앙보훈병원~고덕강일)", "urban", "construction",
         ("https://opengov.seoul.go.kr/policy/34622067", "서울특별시", None),
         "서울시 정보소통광장 사업 정보로 공사 중 확인. 사업기간 2021-08~2028-07, 2028년 7월 준공 계획.", verified_at="2026-12-31"),
    line("dobongsan-okjeong", "도봉산~옥정 광역철도 (7호선 연장)", "urban", "construction",
         ("https://www.gg.go.kr/bbs/boardView.do?bsIdx=469&bIdx=64457047&page=1&menuId=1547&bcIdx=599", "경기도", None),
         "경기도 사업계획 변경(5차) 고시로 사업 진행 확인. 개통 여부는 확인일 기준 공식 확인 못함.", verified_at="2026-12-31"),
    line("okjeong-pocheon", "옥정~포천 광역철도", "urban", "construction",
         ("https://gits.gg.go.kr/web/newboard/3386.do?mode=view&schBcode=&schCon=&schStr=&schType=list&pageIndex=1&pageUnit=8&idx=196636113", "경기도", None),
         "경기도 게시물로 2025-03 기공(1공구 착공) 확인."),
    line("seoul-metro-7-cheongna", "7호선 청라국제도시 연장", "urban", "construction",
         ("https://www.incheon.go.kr/iurail/IU010301", "인천광역시 도시철도건설본부", None),
         "인천시 도시철도건설본부 '시공중인사업' 목록으로 공사 중 확인. 2027년 개통 목표, 추가 정거장은 2029년 개통 예정.", verified_at="2026-12-31"),
    line("ui-sinseol-banghak-extension", "우이신설선 방학 연장", "urban", "construction",
         ("https://cis.seoul.go.kr/TotalAlimi_new/PopInfo.action?cmd=info3&log_cnt_menu=MonthPicList&pjt_cd=1112025091699", "서울특별시 건설알림이", None),
         "서울 제2차 도시철도망 구축계획 선정 노선. 서울시 건설알림이 우선시공분 공사 기록 확인. 전체 구간 본공사 진행률은 미확인."),
    line("seohae-wonsi-seohwaseong", "서해선 원시~서화성 연결", "regional", "construction",
         ("https://www.molit.go.kr/LCMS/DWN.jsp?fold=koreaNews%2Fmobile%2Ffile&fileName=250321%28%EB%8F%99%EC%A0%95%29_%EB%B0%B1%EC%9B%90%EA%B5%AD_2%EC%B0%A8%EA%B4%80__%E2%80%9826%EB%85%84_3%EC%9B%94_%EC%84%9C%ED%95%B4%EC%84%A0_%EB%8B%A8%EC%A0%88%EA%B5%AC%EA%B0%84_%EC%9A%B0%EC%84%A0_%EA%B0%9C%ED%86%B5%28%EC%B2%A0%EB%8F%84%ED%88%AC%EC%9E%90%EA%B0%9C%EB%B0%9C%EA%B3%BC%29.pdf", "국토교통부", "2025-03-21"),
         "국토부 2025-03-21 자료는 '26년 3월 우선 개통 목표. 이후 지연 보도가 있어 확인일 기준 개통을 공식 확인 못함.", verified_at="2026-12-31"),
    line("daejang-hongdae", "대장홍대선 (부천대장~홍대입구)", "regional", "construction", KR_REGIONAL,
         "국가철도공단 주요사업현황: 2025-09 사업 실시계획 승인, 2026-04 전 공구 노반공사 착수계 제출. "
         "공정률 11.6%('26.9월 기준). 제4차 국가철도망 신규사업.", verified_at="2026-12-31"),
    # ---------------- approved (사업 승인·협약, 본공사 착수 미확인) ----------------
    line("shinbundang-yongsan-sinsa", "신분당선 용산~신사", "regional", "approved",
         ("https://www.molit.go.kr/USR/I0204/m_45/dtl.jsp?gubun=4&search=&search_dept_id=&search_dept_nm=&old_search_dept_nm=&psize=10&search_regdate_s=&search_regdate_e=&srch_usr_nm=&srch_usr_num=&srch_usr_year=&srch_usr_titl=&srch_usr_ctnt=&lcmspage=10&idx=17462", "국토교통부", None),
         "국토교통부 고시(용산~강남 민자사업) 확인. 착공 여부는 확인일 기준 공식 확인 못함."),
    line("shinbundang-gwanggyo-homaesil", "신분당선 광교~호매실", "regional", "construction", KR_REGIONAL,
         "국가철도공단 주요사업현황: 노반공사 계속, 공정률 16.05%('26.9월 기준).", verified_at="2026-12-31"),
    # ---------------- basic plan ----------------
    line("chungbuk-line-speed-up", "충북선 고속화 (청주공항~봉양)", "conventional", "basic_plan", KR_CONVENTIONAL,
         "국가철도공단 주요사업현황: 청주공항~봉양 85.5km(신설선 44.8km, 기존선 개량 40.7km). "
         "2023-12 기본계획 고시(국토교통부 제2023-711호), 2024-08 통합기본설계·2025-07 턴키 노반 실시설계 착수. "
         "공정은 설계 중('26.9월 기준). 사업 목록에 싣되 정확한 선형은 확인되지 않아 표시하지 않는다. "
         "운영 충북선·천안~청주공항 복선전철 공사와 별도 사업.", verified_at="2026-12-31"),
    line("seokmun-industrial-access", "석문산단 인입철도 (합덕~석문산단)", "conventional", "basic_plan", KR_CONVENTIONAL,
         "국가철도공단 주요사업현황: 합덕~석문산단 31.2km 단선전철 신설. "
         "2022-04 기본계획 고시(국토교통부 제2022-195호), 2025-06 사업계획 적정성 재검토. "
         "노반·궤도·건축·시스템 기본설계 중('26.9월 기준 공정률 1.0%); 실제 공사 착수 근거로 해석하지 않음. "
         "사업 목록에 싣되 정확한 선형은 확인되지 않아 표시하지 않는다. "
         "2026-12-31 공단 현행 페이지를 재확인했으며 역 대표좌표와 세부 선형 근거는 찾지 못함.", verified_at="2026-12-31"),
    line("molit-susaek-gwangmyeong-high-speed", "수색~서울~광명 고속철도", "high_speed", "basic_plan",
         ("https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95092313&lcmspage=7", "국토교통부", "2026-08-18"),
         "2026-08-19 기본계획 고시 예정 보도. 수색~서울~용산~광명. 공사 중으로 분류하지 않음. 제4차 국가철도망 신규사업."),
    line("seoul-myeonmok", "면목선 (청량리~신내)", "urban", "basic_plan",
         ("https://www.seoul.go.kr/news/news_notice.do?nttNo=463192&tr_code=snews", "서울특별시", "2026-08-03"),
         "서울 제2차 도시철도망 구축계획 선정 노선. 2026-08 노선별 도시철도 기본계획안 공청회. 확정 고시 전이며 선형 좌표는 싣지 않음."),
    # ---------------- network plan (제4차 국가철도망 구축계획 신규사업, 2021) ----------------
    line("gyeongbu-hsr-gwangmyeong-pyeongtaek-2", "경부고속선 광명~평택 2복선화", "high_speed", "network_plan", PLAN4,
         "제4차 국가철도망 구축계획 신규사업(참고1). 후속 단계 미확인."),
    line("arex-express-upgrade", "공항철도 급행화 (서울역~인천공항)", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 기존 선로 개량이라 새 선형이 아님."),
    line("bundang-wangsimni-cheongnyangni", "분당선 왕십리~청량리 단선전철", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업(1.0km). 후속 단계 미확인."),
    line("seohae-gyeongbu-hsr-link", "서해선~경부고속선 연결선 (화성향남~경부고속선)", "high_speed", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("pyeongtaek-bubal", "평택부발선 (평택~부발)", "conventional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("west-gtx-janggi-bucheon", "서부권광역급행철도 (장기~부천종합운동장)", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 국토부 2024 GTX 발표는 GTX-D와 추후 직결 운행을 언급. 후속 단계 미확인."),
    line("byeollae-extension", "별내선 연장 (별내~별가람)", "urban", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("songpa-hanam", "송파하남선 (오금~하남시청)", "urban", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("gangdong-hanam-namyangju", "강동하남남양주선", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("wirye-gwacheon", "위례과천선 (복정~정부과천청사)", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("goyang-eunpyeong", "고양은평선 (새절~고양시청)", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("incheon-2-goyang", "인천2호선 고양 연장", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업(인천 서구~고양 일산서구). 후속 단계 미확인."),
    line("wirye-samdong", "위례삼동선 (위례~삼동)", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("ilsan-line-extension", "일산선 연장 (대화~금릉)", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("bundang-line-extension", "분당선 연장 (기흥~오산)", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("shinbundang-homaesil-bongdam", "신분당선 호매실~봉담", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("shinbundang-northwest-yongsan-samsong", "신분당선 서북부 연장 용산~삼송", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업(용산∼삼송). 서울역 경유는 2017년 서울시 용역이 검토한 대안 중 하나로 확정 경유지가 아님. 후속 단계 미확인."),
    line("second-gyeongin", "제2경인선 (청학~노온사)", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("singuro", "신구로선 (시흥대야~목동)", "regional", "network_plan", PLAN4,
         "제4차 국가철도망 신규사업. 후속 단계 미확인."),
    line("sinansan-yeouido-seoul-phase-2", "신안산선 여의도~공덕~서울역 2단계", "regional", "network_plan",
         ("https://ms.smc.seoul.kr/record/appendixDownload.do?key=e9cb701053f5c5a593efc4a81176b608195b229f68130afaea8f64d63e5cf1a51ace5e896a2abf5a", "서울특별시의회", "2022-12-19"),
         "서울시의회 검토보고서 4쪽의 2단계 구간. 1단계 공사와 구분. 현행 사업 단계는 최신 공식 자료로 재확인 필요."),
    line("seobu-line", "서부선 (새절~서울대입구)", "urban", "network_plan",
         ("https://www.seoul.go.kr/news/news_report.do?nttNo=455351&tr_code=short", "서울특별시", "2026-04-01"),
         "서울 제2차 도시철도망 구축계획 선정 노선. 서울시 발표: 민자 우선협상대상자 지정 취소 후 재공고·재정 전환 검토. 공식 선형 좌표 없음."),
    # ---------------- approved provincial and metropolitan network plans ----------------
    line("gg-wolgot-baegot", "월곶배곧선", "urban", "network_plan", GYEONGGI_NET2,
         "제2차 경기도 도시철도망 12개 노선 중 하나. 2025-12 국토부 망계획 승인·고시, 개별 사업 승인 아님."),
    line("gg-yongin-gwanggyo-extension", "용인선 광교연장", "urban", "network_plan", GYEONGGI_NET2,
         "제2차 경기도 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("gg-suwon-tram-1", "수원도시철도 1호선", "urban", "network_plan", GYEONGGI_NET2,
         "제2차 경기도 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("gg-moran-pangyo", "모란판교선", "urban", "network_plan", GYEONGGI_NET2,
         "제2차 경기도 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("gg-seongnam-1", "성남도시철도 1호선", "urban", "network_plan", GYEONGGI_NET2,
         "제2차 경기도 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("gg-seongnam-2", "성남도시철도 2호선", "urban", "network_plan", GYEONGGI_NET2,
         "제2차 경기도 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("gg-gimpo-hagun-extension", "김포골드라인 학운연장", "urban", "network_plan", GYEONGGI_NET2,
         "제2차 경기도 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("gg-pangyo-opo", "판교오포선", "urban", "network_plan", GYEONGGI_NET2,
         "제2차 경기도 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("gg-dongbaek-sinbong", "동백신봉선", "urban", "network_plan", GYEONGGI_NET2,
         "제2차 경기도 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("gg-gajwa-siksa", "가좌식사선", "urban", "network_plan", GYEONGGI_NET2,
         "제2차 경기도 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("gg-daegok-goyang-siksa", "대곡고양시청식사선", "urban", "network_plan", GYEONGGI_NET2,
         "제2차 경기도 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("gg-deokjeong-okjeong", "덕정옥정선", "urban", "network_plan", GYEONGGI_NET2,
         "제2차 경기도 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("ic-circular-3", "인천 순환3호선", "urban", "network_plan", INCHEON_NET2,
         "제2차 인천 도시철도망 7개 노선 중 하나. 2026-02-13 망계획 최종 승인, 개별 사업 승인 아님."),
    line("ic-yonghyeon-seochang", "용현서창선", "urban", "network_plan", INCHEON_NET2,
         "제2차 인천 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("ic-songdo-tram", "송도트램", "urban", "network_plan", INCHEON_NET2,
         "제2차 인천 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("ic-bupyeong-port", "부평연안부두선", "urban", "network_plan", INCHEON_NET2,
         "제2차 인천 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("ic-line-2-nonhyeon", "인천2호선 논현 연장", "urban", "network_plan", INCHEON_NET2,
         "제2차 인천 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("ic-yeongjong-tram", "영종트램", "urban", "network_plan", INCHEON_NET2,
         "제2차 인천 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("ic-gajwa-songdo", "가좌송도선", "urban", "network_plan", INCHEON_NET2,
         "제2차 인천 도시철도망 노선. 망계획 승인과 개별 사업 승인을 구분."),
    line("ic-line-1-songdo-8", "인천1호선 송도8공구 연장", "urban", "network_plan",
         ("https://www.incheon.go.kr/IC010205/view?beginDt=&curPage=1&endDt=&repSeq=DOM_0000000014168612&srchMainManagerDeptNm=&srchRepContents=&srchRepTitle=", "인천광역시", "2026-02-13"),
         "인천시 보도자료의 예비타당성조사 추진 사업. 제2차 망계획 7개 노선과 별도 구분."),
    line("seoul-wirye-sinsa", "위례신사선", "urban", "network_plan", SEOUL_NET2_CHANGE,
         "2026-02-13 서울 제2차 망계획 변경 고시로 재정사업 전환. 예타 통과 후 기본계획 준비 단계로, 기본계획 확정은 미확인."),
    line("seoul-line-4-express", "4호선 급행화", "urban", "network_plan", SEOUL_NET2_LIST,
         "서울 제2차 도시철도망 구축계획의 기존선 급행화. 새 선형 아님; 후속 사업 단계 미확인."),
    line("seoul-line-5-direct-link", "5호선 직결", "urban", "network_plan", SEOUL_NET2_LIST,
         "서울 제2차 도시철도망 구축계획의 둔촌동~굽은다리 직결. 후속 사업 단계 미확인."),
    # 2020-11-17 고시의 선정 10개 노선 중 기존 원장에 없던 5개. 3차 계획안과는 별개다.
    line("seoul-net2-gangbuk-hoengdan", "강북횡단선 (서울 2차 도시철도망)", "urban", "network_plan", SEOUL_NET2_NOTICE,
         "제2차 서울 도시철도망 선정 노선(청량리역~목동역, 25.72km). 2026-02 변경 고시는 기존 선정 10개를 유지. 제3차 계획안과 별개이며 후속 사업 단계·정확 선형 미확인.", verified_at="2026-09-30"),
    line("seoul-net2-mokdong", "목동선 (서울 2차 도시철도망)", "urban", "network_plan", SEOUL_NET2_NOTICE,
         "제2차 서울 도시철도망 선정 노선(신월동~당산역, 10.87km). 제3차 계획안의 서남선 변경 제안과 별개이며 후속 사업 단계·정확 선형 미확인.", verified_at="2026-09-30"),
    line("seoul-net2-nangok", "난곡선 (서울 2차 도시철도망)", "urban", "network_plan", SEOUL_NET2_NOTICE,
         "제2차 서울 도시철도망 선정 노선(보라매공원~난향동, 4.08km). 제3차 계획안과 별개이며 후속 사업 단계·정확 선형 미확인.", verified_at="2026-09-30"),
    line("seoul-net2-seobu-south", "서부선 남부연장 (서울 2차 도시철도망)", "urban", "network_plan", SEOUL_NET2_NOTICE,
         "제2차 서울 도시철도망 선정 노선(서울대입구역~서울대 정문, 1.72km). 제3차 계획안과 별개이며 후속 사업 단계·정확 선형 미확인.", verified_at="2026-09-30"),
    line("seoul-net2-sillim-north", "신림선 북부연장 (서울 2차 도시철도망)", "urban", "network_plan", SEOUL_NET2_NOTICE,
         "제2차 서울 도시철도망 선정 노선(샛강역~여의도, 0.34km). 제3차 계획안과 별개이며 후속 사업 단계·정확 선형 미확인.", verified_at="2026-09-30"),
    # ---------------- concept ----------------
    line("seoul-metro-5-gimpo-geomdan", "서울5호선 김포·검단 연장", "urban", "network_plan",
         ("https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95091771", "국토교통부", "2026-03-10"),
         "국토교통부 2026-03 예비타당성조사 통과 발표. 기본계획 확정·착공은 미확인."),
    line("gtx-d-seoul-concept", "GTX-D 김포·인천~팔당·원주 구상", "regional", "concept", GTX2024,
         "국토부 2024 GTX 발표: 5차 국가철도망 반영 추진 신규 노선, 구간·역 미확정. 5차 계획은 확인일 기준 미고시."),
    line("gtx-e-seoul-concept", "GTX-E 인천~덕소 구상", "regional", "concept", GTX2024,
         "국토부 2024 GTX 발표: 인천~대장(D노선 공용)~덕소 구상. 구간·역 미확정."),
    line("gtx-f-concept", "GTX-F 순환 구상", "regional", "concept", GTX2024,
         "국토부 2024 GTX 발표: 교산~왕숙2 우선 추진 구상. 구간·역 미확정."),
    line("gtx-a-pyeongtaek-extension", "GTX-A 동탄~평택지제 연장", "regional", "concept", MOLIT2026,
         "국토부 2026 업무계획: 연장 사업은 타당성조사 등 후속 절차 이행. 2024 발표 기준 20.9km."),
    line("gtx-b-chuncheon-extension", "GTX-B 마석~가평·춘천 연장", "regional", "concept", MOLIT2026,
         "국토부 2026 업무계획: 가평·춘천 연장, 타당성조사 등 후속 절차."),
    line("gtx-c-dongducheon-extension", "GTX-C 덕정~동두천 연장", "regional", "concept", MOLIT2026,
         "국토부 2026 업무계획: 동두천 연장, 타당성조사 등 후속 절차."),
    line("gtx-c-south-extension", "GTX-C 수원~화성·오산·평택·천안·아산 연장", "regional", "concept", MOLIT2026,
         "국토부 2026 업무계획: 화성·오산·평택·천안·아산 연장, 타당성조사 등 후속 절차."),
    line("seoul-net3-gangbuk-hoengdan", "강북횡단선 (서울 3차 도시철도망 계획안)", "urban", "concept", SEOUL_NET3,
         "제3차 서울시 도시철도망 구축계획(안) 2차 공청회(2026-07-29). 확정 고시 전 계획안."),
    line("seoul-net3-nangok", "난곡선 (서울 3차 도시철도망 계획안)", "urban", "concept", SEOUL_NET3,
         "제3차 서울시 도시철도망 구축계획(안). 확정 고시 전 계획안."),
    line("seoul-net3-seonam", "서남선 (서울 3차 도시철도망 계획안)", "urban", "concept", SEOUL_NET3,
         "제3차 서울시 도시철도망 구축계획(안). 구 목동선을 확장한 안. 확정 고시 전 계획안."),
    line("seoul-net3-seobu-south", "서부선 남부 연장 (서울 3차 도시철도망 계획안)", "urban", "concept", SEOUL_NET3,
         "제3차 서울시 도시철도망 구축계획(안). 확정 고시 전 계획안."),
    line("seoul-net3-sillim-north", "신림선 북부 연장 (서울 3차 도시철도망 계획안)", "urban", "concept", SEOUL_NET3,
         "제3차 서울시 도시철도망 구축계획(안). 확정 고시 전 계획안."),
]

# Only explicit service identities carry region/number metadata. A facility
# sharing its tracks never inherits the passenger service's number or region.
NUMBERED_SERVICES = {
    "seoul-metro-1": ("capital-area", "수도권", "1"),
    "seoul-metro-3": ("capital-area", "수도권", "3"),
    "seoul-metro-4": ("capital-area", "수도권", "4"),
    **{f"seoul-metro-{n}": ("seoul", "서울", str(n)) for n in (2, 5, 6, 7, 8, 9)},
    "incheon-metro-1": ("incheon", "인천", "1"),
    "incheon-metro-2": ("incheon", "인천", "2"),
    "daejeon-metro-1": ("daejeon", "대전", "1"),
    "gwangju-metro-1": ("gwangju", "광주", "1"),
    **{f"daegu-metro-{n}": ("daegu", "대구", str(n)) for n in (1, 2, 3)},
    **{f"busan-metro-{n}": ("busan", "부산", str(n)) for n in (1, 2, 3, 4)},
}
for item in LEDGER:
    if item["id"] in NUMBERED_SERVICES:
        item["regionId"], item["regionName"], item["number"] = NUMBERED_SERVICES[item["id"]]
    if item["kind"] == "service":
        item["serviceId"] = "gtx-a" if item["id"] in {"gtx-a-north", "gtx-a-suseo-dongtan"} else item["id"]
    if item["id"].startswith("seoul-net3-"):
        item["sourceUrl"], item["sourceName"], item["sourceDate"] = SEOUL_NET3_LINES
        item["verifiedAt"] = "2026-10-03"
        item["note"] += " 2026-06-10 서울시 발표가 개별 노선과 구간을 명시한다."
    if item["id"] == "korail-gyeongwon-line":
        item["sourceUrl"], item["sourceName"], item["sourceDate"] = KTDB_FACILITIES
        item["verifiedAt"] = "2026-10-03"
    if item["id"] == "korail-jungbunaeryuk-line":
        item["note"] = "코레일 일반선 운영노선 표의 부발~문경. 전국 고정 PBF의 운용 시설을 수록하며 여객 운행계통과 구분한다."
    if item["id"] == "korail-chungbuk-line":
        item["note"] = "국가철도공단 철도역 정보와 국가교통DB 조치원~봉양 원장으로 확인. 전국 고정 PBF의 충북선 운용 시설을 수록한다."
    if item["id"] == "korail-janghang-line":
        item["note"] = "국가교통DB 원장의 천안~익산 시설과 국토부 2024-11-01 개통 자료를 대조. 전국 고정 PBF의 장항선 운용 시설을 수록한다."
    if item["id"] == "korail-seohae-line":
        item["note"] = "국토부 2024-11-01 서화성~홍성 개통 자료와 고정 OSM 시설을 대조. 수도권 전철 서해선 운행계통과 구별하고 기존 공용 선로의 시설 소속을 유지한다."
    if item["id"] == "korail-gyeongbu":
        item["sourceUrl"], item["sourceName"], item["sourceDate"] = KTDB_FACILITIES
        item["verifiedAt"] = "2026-10-03"
        item["note"] = "국가교통DB 원장의 서울~부산 시설. 전국 고정 PBF의 경부선 운용 시설을 수록한다. 호남선과 활용하는 충청권 광역철도는 별도 공사 중 사업이다."

for item in LEDGER:
    if item["sourceUrl"] == KTDB_FACILITIES[0]:
        item["note"] += " 문서 기준월은 2024-12이며 정확한 발행일은 미확인이다. URL의 20250805는 업로드 경로이므로 발행일로 사용하지 않는다."

# Retained only in the audit, not the public ledger or match rules.
EXCLUDED_PLANS = [{
    "id": "seoul-line-9-phase-4-extra",
    "name": "9호선 4단계 추가연장 (고덕강일1~강일)",
    "previousSourceUrl": SEOUL_NET2_NOTICE[0],
    "reviewedAt": "2026-10-03",
    "reason": "2020 조건부 고시는 있으나 2026 변경 원문과 조건 충족 근거를 확보하지 못해 현재 사업 상태를 검증할 수 없음. 공사 중 4단계 본구간과 구별하여 공개 원장에서 제외.",
}]


# OSM 노선 관계나 시설 way 이름이 빠뜨려 같은 노선 선로가 중간에 끊긴 구간. 고정 PBF의 실제
# way ID만 적는다. 근접·같은 색·같은 이름은 근거로 쓰지 않으며, 각 구간은 노선의 열린 두 끝을
# 다른 선로가 3km 이내 거의 직선으로 잇는 경우만 수록했다(2026-10-03 기준망 점검).
GAP_FILL_WAYS = {
    "korail-suin-bundang": ((405403198, 405403200, 405430402, 405430421, 405430940, 405430942, 405430944,
                             405430948, 405431930, 405431932, 405451620, 545574703, 778783890, 778783891,
                             778783894, 903353259, 1010188323, 1010188324, 1010188326, 1010188327,
                             1025050686, 1025050689, 1025050704),
                            "왕십리~청량리 운행 구간. 경원선·중앙선 선로를 공용하며 노선 관계에서 빠져 있다."),
    # 관계가 태화강에서 끝나 연장 구간을 잇는다. 태화강 승강장 선로에서 북울산역까지 상·하행 본선이다.
    "korail-donghae-metro": (DONGHAE_EXTENSION_WAYS,
                             "태화강~북울산 연장(2026-12-31 운행 시작). 동해선 시설 선로를 공용한다."),
    "korail-gyeongbu": ((311725619, 1063621402, 1063621403, 1175017269), "구로 분기부. 경인선 이름 선로로 이어진다."),
    "korail-gyeongui-line": ((838994932,), "대곡 부근. 경의·중앙선과 서해선이 공용하는 선로."),
    "korail-janghang-line": ((624334393, 624334410, 624334418, 624334424), "천안 분기부."),
    "korail-jungang-line": ((404546099,), "상봉 부근 이름 없는 연결 조각."),
    "korail-jungbunaeryuk-line": ((584251555, 584251560, 584251561, 584251564, 584251565, 628199119,
                                   973224654, 985113337, 985113338),
                                  "부발 분기부. 경강선과 만나는 연결 선로."),
    "korail-ktx-gyeongbu-seoul": ((549101462, 1205424181), "천안 부근 경부선 공용 구간."),
    "kr-gyeongbu-high-speed": ((406852834, 406852866, 586975440, 586975441, 639245095, 942123150), "대전역 진입부."),
}

# 철도 추출 범위 경계에서 잘린 시설 선로를 범위 안 마지막 수록역에서 끝낸다. boundary는 잘라낼
# 끝이 범위 경계에 닿는 지점(300m 이내 끝점 묶음)이다. 범위 밖으로 잠깐 나갔다 들어오는 구간
# (호남선 흑석리~계룡 부근)은 대상이 아니며 고정 PBF 재생성 시 범위 확장으로만 메울 수 있다.
BOUNDARY_TRIMS = [
    {"lineId": "korail-gyeongbu", "stationId": "kr15067652-korail-gyeongbu-옥천", "boundary": [127.5885, 36.26]},
    {"lineId": "korail-jungang-line", "stationId": "kr15127532-korail-jungang-line-서원주", "boundary": [127.92, 37.3164]},
    {"lineId": "korail-janghang-line", "stationId": "kr15067652-korail-janghang-line-대천", "boundary": [126.5964, 36.26]},
    {"lineId": "korail-chungbuk-line", "stationId": "kr15067652-korail-chungbuk-line-충주", "boundary": [127.92, 37.0114]},
    {"lineId": "korail-jungbunaeryuk-line", "stationId": "kr15067652-korail-chungbuk-line-충주", "boundary": [127.92, 36.9488]},
    {"lineId": "korail-honam-line", "stationId": "kr15067652-korail-honam-line-계룡", "boundary": [127.2284, 36.26]},
    {"lineId": "korail-gangneung-line", "stationId": "kr15127532-korail-gangneung-line-만종", "boundary": [127.92, 37.3683]},
    {"lineId": "kr-gyeongbu-high-speed", "stationId": "kr15067652-kr-gyeongbu-high-speed-대전", "boundary": [127.5874, 36.26]},
]


def public_lines() -> list[dict]:
    """Ledger rows without the private `_match` key, in ledger order."""
    return [{key: value for key, value in item.items() if key != "_match"} for item in LEDGER]


def match_rules() -> dict[str, dict]:
    return {item["id"]: item["_match"] for item in LEDGER if item["_match"] is not None}
