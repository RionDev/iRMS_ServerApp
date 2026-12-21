# iRMS 서버 App

서버 모니터링 앱. 화면: 서버 목록 · 에이전트 · 열람 기록(권한). (목업의 그룹 관리·태그·서버별 소속 팀은 2026-11-23 실기 검토에서 뺐다. 앱 자체를 admin 앱에서 엔진 팀 전용으로 둔다)

## 책임

메뉴는 묶음 두 개 — 모니터링(서버 목록 · 에이전트) · 기록(열람 기록, 기능 키 `server_audit` 있을 때만). 화면마다 머리 띠 `description` 한 줄.

- 서버 목록(`pages/ServerListPage`): 맨 위 숫자 칸 한 줄(56px, `components/ServerStats` — 전체 서버 · 정상 · 경고·위험 · 미수신 · 오프라인(꺼 둔 장비) · 승인 대기, 왼쪽 이름 · 오른쪽 숫자) → **카드 한 장**: 검색 줄(`SearchBar inCard` 56px — 이름·호스트명·IP·용도 · OS · 팀 | 갱신 시각 · 새로고침 · CSV · 서버 등록) → 상태 띠 40px(`components/ServerSearchBar` — "상태" 칩 전체/정상/경고/위험/오프라인/미수신 · 구분선 · "승인 대기" 칩 · 오른쪽 "1분마다 저절로 새로 고침" · 표|맵 전환) → 표 또는 맵. 칩에는 건수를 넣지 않는다(숫자 칸에 있다). 승인 대기 칩을 켜면 상태 칩은 "전체" 로 돌아가고, 상태 칩을 누르면 승인 대기가 꺼진다. 고른 보기는 localStorage `server.listView`(기본 맵). 60초마다 자동 새로고침(정보 수정 · 접속 정보 창이 열려 있으면 쉰다). 검색 조건(팀 · 승인 대기 포함)은 표 · 맵 모두 BE 로 그대로 보낸다
  - 표: common `PagedTable`, 칸 6개(`components/ServerTable` `useServerColumns`) — 상태 · 이름(+ 승인 대기 회색 `Chip`) · IP · 용도(말줄임) · "CPU · 메모리 · 디스크"(한 칸에 짧은 막대 셋, `Meter compact`, 꺼진 서버는 "-") · 마지막 수신. 팀 · OS 는 상세 서랍 개요에 있다
  - 맵(`components/ServerMap` + `utils/locationLayout`): 설치 위치(location) 값을 **정리 없이 그대로** 묶은 관계망. 위치가 다른 서버의 IP 면 그 서버(ESXi 등 호스트) 위의 VM 으로 잇고, 아니면 위치 글자가 묶음(허브), 비면 "위치 미지정". 운영 값은 `Server Room` 과 ESXi 호스트 IP 라 `Server Room → 호스트 → VM` 이 된다. 점 색 = 상태, 문제 서버가 묶음 안쪽. 노드를 누르면 표와 같은 상세 서랍, 위치 이름표를 누르면 그 묶음으로 확대. 검색 · 칩은 전체 배치를 유지하고 안 맞는 서버만 흐리게. 끌기 이동 · 휠 확대. 바탕은 끌기가 시작될 때만 포인터를 잡는다(먼저 잡으면 노드 클릭이 안 먹는다). 범례(상태 · 호스트 묶음 · 호스트 → VM) · 조작 안내 · "맞춤" 은 맵 **아래 40px 띠**에 둔다 — 맵 위에 겹치지 않는다. 올리면 뜨는 카드: 이름 · IP · 상태 · 용도 · OS · 자원 · 마지막 수신 · 경고 사유
- 서버 상세(서랍 720px, `components/ServerDetail`): 머리(이름 · 상태 배지 · 승인 대기 `Chip` · ×, 아래 IP · OS · "n초 전 수신") → 사유 상자(경고 노랑 · 위험 빨강 — `stateReasons`. 미수신 · 승인 대기 안내도 같은 상자) → 탭 [개요 · 감시 서비스 n(ESXi 는 "VM n") · 저장소 · 기록] → 아래 고정 단추 줄(승인(승인 대기일 때만, 파란 주 단추) · 에이전트 설치(보고 없는 서버) · 접속 정보(BE `can_view_credentials` — 서버 소속 팀 LEAD 이상 · ADMIN) · 정보 수정, 오른쪽 "삭제는 [정보 수정] 창 안에"). 머리 · 탭 · 단추 줄은 고정, 탭 내용만 스크롤
  - 개요: 자원 상자 셋(CPU · 메모리 · 디스크) → CPU 최근 30분 → 기본 정보(관리 팀 · 담당자 · 용도 · 설치 위치 · 메모) → 장비(OS · 사양 · 디스크 · 가동 시간 · 서버 시계 · 에이전트 · 장비 식별자(에이전트가 읽은 하드웨어 시리얼) · 마지막 수신) → 접속 · 네트워크(접속 · 허용된 외부 IP · 사용 포트 · 접근 허용 IP) → 설치(설치 항목 · 컴파일러)
  - 감시 서비스: 서버 config.env SERVICES 에 지정한 프로세스의 실행/중지. VM 은 따로(ESXi 는 전부 VM, 그 외는 desc 가 "… VM")
  - 저장소: `components/StorageTable` — 한 줄 = 디스크 한 개. hw.disks 의 os_device 로 hw.mounts(df 줄)를 잇고, RAID 열, 원격 마운트(NFS)는 볼륨 하나 = NAS 안 디스크 하나로 한 줄
  - 기록: 최근 이벤트(에이전트가 보낸 비정상 종료 · 장비 교체) + 장비 이력(사람이 적는 기록: 날짜 · 내용 · 작성자, 읽기만 — 추가 · 삭제는 [정보 수정] 창, 저장 때 `/history` POST · DELETE)
- 서버 등록 · 수정 · 승인(Modal 720, `components/ServerForm`): 두 칸 격자(IP · OS · 이름 · 관리 팀 · 담당자 · 설치 위치) + 용도 → 구획 "접속"(접속 계정 — 방법|포트|계정|비밀번호, 서버당 여러 줄, BE `accounts` / `server_accounts`; 방법은 `components/ComboInput` 선택지(기본 포트 표시) + 자유 입력, 방법을 바꾸면 포트가 비었거나 이전 기본 포트일 때만 새 기본 포트로 · 사용 포트(용도|포트, `utils/ports.ts` 가 `HTTP:80` 문자열로) · 접근 허용 IP · 허용된 외부 IP(IP|설명 줄, `utils/iplist.ts` 가 `IP:설명` 문자열로)) → 구획 "기록 · 설치"(장비 이력 · 설치 항목 · 컴파일러) → 메모(엑셀 etc) → 상태. 등록 창 맨 위에 "에이전트를 설치하면 자동 등록되니 직접 등록은 NAS · 스위치처럼 못 까는 장비만" 안내 상자. 등록 직후 에이전트 설치 안내 모달(`utils/install.ts`). **삭제는 수정 창 왼쪽 아래 빨간 글씨 "이 서버 삭제" → common `ConfirmModal`(danger)** — 브라우저 `confirm()` 을 쓰지 않는다
- **승인 대기**: 에이전트가 처음 보고하면 BE 가 서버를 자동 등록하고 `status=1`(승인 대기)로 둔다. 숫자 칸 · 승인 대기 칩 · 표의 회색 꼬리표 · 서랍의 "승인" 단추로 보인다. 승인은 수정 창(제목 "서버 승인")에서 관리 팀을 골라 저장. 비활성(`status=3`)은 폐기 서버 보관용
- 열람 기록(`pages/AuditPage`, `/audit`): common `PagedTable` 카드 한 장, 검색 줄(`SearchBar inCard`)에 기간 · 행위 · 서버 · 사람. 접속 정보 열람 · 서버 등록/수정/삭제 · 접속 계정 변경 · 장비 이력 변경 · 자동 등록. 기능 키 `server_audit`(기본 ADMIN) — 메뉴는 `useServerNavItems()` 가 권한 있을 때만 붙인다
- 접속 정보 모달: 본인 비밀번호 확인(취소 · 확인 단추). 틀리면 BE 403 → 입력칸 아래 빨간 글씨(401 은 공용 클라이언트가 토큰 만료로 처리하므로 BE 가 403 을 준다)
- 에이전트(`pages/AgentPage`): 표 카드 맨 위 56px 줄에 "최신 버전" + 플랫폼별 회색 `Chip`(GitLab `<플랫폼>/VERSION`) + 안내 + 파란 "설치 명령 보기" → OS 별(Linux/Unix · Windows · ESXi) 명령과 복사 버튼(`components/InstallGuide.tsx`, 내용은 `utils/install.ts`). 같은 모달을 서버 등록 직후와 미수신 서버 상세에도 쓴다. 칸: 이름(목록과 같은 이름) · 호스트명(흐린 고정폭) · IP · OS · 에이전트 버전(최신보다 낮으면 "업데이트 필요") · 마지막 수신. 서버 시계는 상세 개요에만

## 상태 표현 (BE `state` 그대로)

| state | 배지 | 뜻 |
| --- | --- | --- |
| ok / warning / danger | 정상 / 경고 / 위험 | 90초 안에 보고가 있고 임계값으로 판정 |
| offline | 오프라인 | 보고하다 끊김 (90초 초과) |
| unreported | 미수신 | IP 는 등록됐지만 보고가 한 번도 없음 (꺼져 있거나 에이전트 미설치). 별도 TCP/ICMP 확인 없음 |

상세 머리 아래 사유 상자에 경고·위험인 **이유**(`utils/format.ts` `stateReasons`, BE `_state_expr` 와 같은 규칙)를 줄로 보여 준다. 목록 표에서는 배지에 마우스를 올리면 같은 이유가 카드(`components/HoverCard`)로 뜬다. S.M.A.R.T 표에서 재할당·대기 섹터·마모·FAILED 디스크 줄은 주황/빨강. 용량은 `sizeLabel` 로 1TB 넘으면 TB. 상태 배지는 common `StatusBadge`(`components/StateBadge` 가 상태 → tone 으로 바꾼다), 미수신만 점선 테두리를 둘러 오프라인과 가른다. CPU·메모리 미터는 online 일 때만, 디스크는 마지막 값이라 항상 그린다.

## 구조

- `src/features.ts` — 기능 키 (BE resource_service `src/features.py` 와 동일)
- `src/types/server.ts` — BE 응답 타입, `src/services/serverService.ts` — API 호출 (`/api/resource/*`)
- `src/utils/format.ts` — 상태 라벨·팀 이름·"n초 전"·가동 시간·시계 차이 표기
- `src/components/` — StateBadge(common StatusBadge 감쌈) · Meter · Sparkline · ServerStats · ServerSearchBar · ServerTable(표 칸 정의) · ServerMap(위치 맵) · ServerDetail · ServerForm · StorageTable · InstallGuide · ComboInput(입력+선택지) · HoverCard(마우스 카드)
- 표 · 확인 창 · 배지 · 칩 · 오류 띠는 common(`PagedTable` · `ConfirmModal` · `StatusBadge`/`Chip` · `Chips` · `ErrorBanner`)을 쓴다 — 앱에 사본을 두지 않는다
- `src/pages/` — ServerListPage · AgentPage · AuditPage, `src/navigation.tsx` — 사이드바

## 고유 규칙

- 독립 실행 시 Vite dev server 포트 3007 사용, 게이트웨이 경로 `/server/`
- 이력(`/metrics`)은 시간 창 조회라 페이지네이션 대상이 아니다. 목록·이벤트는 cursor 페이지네이션

## 앱·기능 권한 (필수)

- 페이지 진입은 `useAppAccess("/server")`, **API 를 부르는 메뉴·버튼은 모두 `useFeatures("/server").can(<기능 키>)` 로 숨긴다**
- 역할(`user.role === ...`)로 직접 분기하지 않는다 — 직위·팀 제한은 관리자가 admin 앱 → 앱 상세 → 기능 권한에서 정한다
- 기능 키는 `src/features.ts` 에 두고 BE 서비스 `src/features.py` 와 같은 값을 쓴다. 새 기능이면 BE 에 먼저 추가한다
- FE 는 숨기기만 한다. 실제 차단은 BE `feature_dependency` 가 JWT·API 키 모두 같은 규칙으로 한다 (403). 상세: `common/docs/auth.md` "useFeatures"

## 사용 안내 (필수)

- 화면마다 `AppLayout` `guide` — `server/list@2` · `server/agents@2` · `server/audit@2`. 대상은 `data-guide`(`TableBlock` · `PagedTable` · `SearchBar` 는 `guide` prop)
- 화면에 기능을 더하면 그 화면 안내 단계도 같이 고친다. 상세: `common/docs/components.md` 1.3
