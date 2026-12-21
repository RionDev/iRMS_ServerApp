import type { GuideConfig } from "@common/components/GuideTour";
import { AppLayout } from "@common/components/AppLayout";
import { TABLE_ROW_H, TABLE_THEAD_H, type TableColumn } from "@common/components/BaseTable";
import { PagedTable } from "@common/components/PagedTable";
import { SearchBar } from "@common/components/SearchBar";
import { SearchInput } from "@common/components/SearchInput";
import { SearchSelect } from "@common/components/SearchSelect";
import { useAppAccess } from "@common/hooks/useAuth";
import { useFeatures } from "@common/hooks/useFeatures";
import { useFixedPageSize, LAYOUT } from "@common/hooks/useFixedPageSize";
import { usePagedNav } from "@common/hooks/usePagedNav";
import { useThemeStore } from "@common/stores/themeStore";
import { useCallback, useState } from "react";
import { SERVER_APP, ServerFeature } from "../features";
import { useServerNavItems } from "../navigation";
import { getAudit } from "../services/serverService";
import type { AuditAction, AuditEntry, AuditQuery } from "../types/server";
import { AUDIT_ACTION_LABEL, formatDateTime } from "../utils/format";

/** 표 카드 한 장(검색 줄이 카드 안) — 머리 · 바닥 · 여백 + 카드 테두리 · 검색 줄 · 표 머리 · 쪽 번호 */
const OVERHEAD = LAYOUT.HEADER_H + LAYOUT.FOOTER_H + LAYOUT.MAIN_PAD_Y + LAYOUT.TABLE_BLOCK_BORDER_Y + LAYOUT.SEARCHBAR_H + TABLE_THEAD_H + LAYOUT.PAGINATION_H;

/** 열람 기록: 접속 정보 열람 · 서버 등록/수정/삭제 · 접속 계정 변경 · 장비 이력 변경 · 자동 등록. 기능 키 server_audit (기본 ADMIN) */
const AUDIT_GUIDE: GuideConfig = {
  id: "server/audit@2",
  steps: [
    { target: "audit-search", title: "검색", body: "기간, 행위(접속 정보 열람 · 서버 등록 · 수정 · 삭제 등), 서버, 사람으로 찾습니다." },
    { target: "audit-table", title: "기록", body: "누가 언제 어느 IP 에서 무엇을 했는지 남습니다. 접속 정보 열람은 파란 글씨로 표시됩니다." },
  ],
};

export function AuditPage() {
  useAppAccess(SERVER_APP);
  const { theme } = useThemeStore();
  const navItems = useServerNavItems();
  const { can, loaded } = useFeatures(SERVER_APP);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [action, setAction] = useState("");
  const [q, setQ] = useState("");
  const [who, setWho] = useState("");
  const [query, setQuery] = useState<AuditQuery>({});
  const pageSize = useFixedPageSize({ overhead: OVERHEAD, rowHeight: TABLE_ROW_H });
  const key = JSON.stringify(query);
  const fetcher = useCallback(
    (cursor: string | undefined, snapshotIdx: number | undefined, size: number) => getAudit(query, cursor, snapshotIdx, size),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  const nav = usePagedNav<AuditEntry>({ fetcher, size: pageSize, deps: [key] });

  const build = (): AuditQuery => {
    const f: AuditQuery = {};
    if (from) f.from = from;
    if (to) f.to = to;
    if (action) f.action = action as AuditAction;
    if (q.trim()) f.q = q.trim();
    if (who.trim()) f.who = who.trim();
    return f;
  };
  const mono: React.CSSProperties = { fontFamily: "ui-monospace, Menlo, Consolas, monospace" };
  const muted: React.CSSProperties = { color: theme.colors.textMuted };
  const columns: TableColumn<AuditEntry>[] = [
    { key: "created_at", label: "일시", width: "208px", render: (r) => <span style={mono}>{formatDateTime(r.created_at)}</span> },
    { key: "server", label: "서버", render: (r) => <span><span style={mono}>{r.server_ip ?? "-"}</span>{r.hostname && <span style={{ ...muted, marginLeft: "6px" }}>{r.hostname}</span>}{r.server_id == null && r.server_ip && <span style={{ ...muted, marginLeft: "6px", fontSize: theme.fontSize.sm }}>(삭제됨)</span>}</span>, cellStyle: { textAlign: "left" } },
    { key: "who", label: "누가", width: "120px", render: (r) => r.user_name ?? <span style={muted}>{r.changed_by == null ? "에이전트" : "-"}</span> },
    { key: "client_ip", label: "접속 IP", width: "140px", render: (r) => <span style={mono}>{r.client_ip ?? "-"}</span> },
    { key: "action", label: "행위", render: (r) => <span><b style={{ fontWeight: 500, ...(r.action === "credentials_view" ? { color: theme.colors.primarySoftText } : {}) }}>{AUDIT_ACTION_LABEL[r.action] ?? r.action}</b>{r.content && !r.content.startsWith(AUDIT_ACTION_LABEL[r.action] ?? "\u0000") && <span style={{ ...muted, marginLeft: "8px" }}>{r.content}</span>}</span>, cellStyle: { textAlign: "left" } },
  ];

  const reset = () => { setFrom(""); setTo(""); setAction(""); setQ(""); setWho(""); setQuery({}); };

  return (
    <AppLayout
      title="열람 기록"
      description="접속 정보 열람, 서버 등록 · 수정 · 삭제, 자동 등록을 누가 언제 했는지 남긴 기록입니다."
      appName="서버"
      sidebarItems={navItems}
      version={__APP_VERSION__}
      contentMaxWidth="none"
      guide={AUDIT_GUIDE}
    >
      {loaded && !can(ServerFeature.AUDIT) ? (
        <p style={{ color: theme.colors.textMuted }}>열람 기록을 볼 권한이 없습니다. (admin 앱 → 서버 → 기능 권한 "열람 기록 조회")</p>
      ) : (
        <PagedTable
          guide="audit-table"
          nav={nav}
          columns={columns}
          rowKey={(r) => r.idx}
          error={nav.error}
          onRetry={nav.refresh}
          empty="조건에 맞는 기록이 없습니다."
          emptyHint="기간을 넓히거나 초기화를 누르세요."
          toolbar={
            <SearchBar inCard guide="audit-search" onSearch={() => setQuery(build())} onReset={reset}>
              <SearchInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="시작일" style={{ width: "150px" }} />
              <span style={muted}>~</span>
              <SearchInput type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="종료일" style={{ width: "150px" }} />
              <SearchSelect value={action} onChange={(e) => setAction(e.target.value)} aria-label="행위">
                <option value="">전체 행위</option>
                {Object.entries(AUDIT_ACTION_LABEL).filter(([k]) => k !== "other").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </SearchSelect>
              <SearchInput placeholder="서버 IP · 호스트명" value={q} onChange={(e) => setQ(e.target.value)} aria-label="서버" style={{ width: "200px" }} />
              <SearchInput placeholder="사람 이름" value={who} onChange={(e) => setWho(e.target.value)} aria-label="사람" style={{ width: "150px" }} />
            </SearchBar>
          }
        />
      )}
    </AppLayout>
  );
}
