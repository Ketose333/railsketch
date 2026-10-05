# 원장 규칙 일치 미귀속 선로 후보

- OSM 원천: `2026-09-28`, SHA256 `7ca21942bb70064b12fa4b619d1bc123a99223bd3a8a207998691ef9bf0600ff`
- 원시 근거 파일 SHA256: `1f9aadd8c51d6be6b0586c373319246697438879665042cae1b7f5254d5fdc9e`
- 경계 보정 근거 SHA256: `05bbb233f466400d5c8836397e42dd2886e1107c0b61dd21f3257757e1bd189f`
- 비교 규칙: `scripts.route_classifier.facility_lines(name-or-name:ko, ref)`
- 대조 범위: 근거 대기 1145개 중 정확 이름/ref 규칙 후보 0개 (경계 제거 0개, 경계 분할 0개, 경계 근거 미확인 0개)

| 원장 노선 | 미해결 | 매핑 선로 인접 | 기존 노선 잔여 | 경계 제거 | 경계 분할 | 근거 미확인 | 후보 합계 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |

## 판정과 제한

- 후보는 고정 `track-evidence.json`의 전체 OSM way 태그에서 현재 원장의 정확한 way-name/ref 규칙과 일치한 경우입니다. 후보가 공개 소유권을 뜻하지는 않습니다.
- 경계 제거 조각 162개는 `route-mapping-evidence.json`의 해당 노선 `boundaryTrim.removedTrackIds`에 직접 기록되어 있습니다.
- 경계 분할 조각 13개는 같은 파일의 `boundaryTrim.splitTrackIds`에 기록된 안쪽 조각에서 분리된 바깥 조각입니다.
- 현 집계에서는 경계 보정 근거가 없는 정확 이름/ref 후보가 없습니다. 이후 재생성에서 이 수치가 생기면 별도 미확정 후보로 표시합니다.
- 거리 인접, 노선 관계, 같은 way의 절단 조각은 이 보고서에서 새 연결이나 운행을 추론하는 데 사용하지 않았습니다. 모든 원시 evidence의 `segment_connection_unverified`는 계속 참입니다.
- 행별 후보 ID, 경계 보정 노선, 같은 OSM way의 현재 매핑 노선은 `facility-line-candidates.json`에서 확인할 수 있습니다.
