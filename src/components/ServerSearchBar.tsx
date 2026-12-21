import { Chips } from "@common/components/Chips";
import { SearchBar } from "@common/components/SearchBar";
import { SearchInput } from "@common/components/SearchInput";
import { SearchSelect } from "@common/components/SearchSelect";
import { LAYOUT } from "@common/hooks/useFixedPageSize";
import { useThemeStore } from "@common/stores/themeStore";
import { useState, type ReactNode } from "react";
import type { ServerListQuery, ServerState } from "../types/server";
import { STATE_LABEL } from "../utils/format";

export type ServerFilters = ServerListQuery;

interface ServerSearchBarProps {
  onSearch: (filters: ServerFilters) => void;
  state: ServerState | "";
  onStateChange: (s: ServerState | "") => void;
  /** 검색 줄 오른쪽 끝 (갱신 시각 · 새로고침 · CSV · 서버 등록) */
  actions?: ReactNode;
  /** 상태 띠 오른쪽 끝 (표 | 맵 전환) */
  view?: ReactNode;
}

const CHIP_STATES: (ServerState | "")[] = ["", "ok", "warning", "danger", "offline", "unreported"];

/**
 * 서버 목록 카드 위쪽 — 검색 줄 56px(팀 · OS · 이름/IP/용도) + 상태 띠 40px(상태 칩 · 승인 대기 · 표|맵).
 * 표 카드 · 맵 카드 안 맨 위에 같은 모양으로 둔다. 칩에는 건수를 넣지 않는다(위 숫자 칸 한 줄에 있다).
 */
export function ServerSearchBar({ onSearch, state, onStateChange, actions, view }: ServerSearchBarProps) {
  const { theme } = useThemeStore();
  const c = theme.colors;
  const [os, setOs] = useState("");
  const [q, setQ] = useState("");
  const [team, setTeam] = useState("");
  const [pending, setPending] = useState(false);

  const build = (): ServerFilters => {
    const f: ServerFilters = {};
    if (os.trim()) f.os = os.trim();
    if (q.trim()) f.q = q.trim();
    if (team) f.team = team;
    if (pending) f.pending = true;
    return f;
  };

  const togglePending = () => {
    const v = !pending;
    setPending(v);
    const f = build();
    if (v) f.pending = true;
    else delete f.pending;
    onSearch(f);
    if (v && state) onStateChange("");
  };
  const pickState = (s: ServerState | "") => {
    if (pending) {
      setPending(false);
      const f = build();
      delete f.pending;
      onSearch(f);
    }
    onStateChange(s);
  };

  return (
    <>
      <SearchBar
        inCard
        guide="server-search"
        onSearch={() => onSearch(build())}
        onReset={() => { setOs(""); setQ(""); setTeam(""); setPending(false); onSearch({}); onStateChange(""); }}
        actions={<span data-guide="server-actions" style={{ display: "inline-flex", gap: "8px", alignItems: "center" }}>{actions}</span>}
      >
        <SearchInput placeholder="이름 · 호스트명 · IP · 용도" value={q} onChange={(e) => setQ(e.target.value)} aria-label="검색" style={{ width: "240px" }} />
        <SearchInput placeholder="OS (예: Ubuntu, Windows)" value={os} onChange={(e) => setOs(e.target.value)} aria-label="OS" style={{ width: "176px" }} />
        <SearchSelect value={team} onChange={(e) => setTeam(e.target.value)} aria-label="팀" style={{ width: "112px" }}>
          <option value="">팀 전체</option>
          <option value="ENGINE">Engine</option>
          <option value="ANALYST">Analyst</option>
        </SearchSelect>
      </SearchBar>
      <div
        data-guide="server-chips"
        style={{ flex: `0 0 ${LAYOUT.FILTER_ROW_H}px`, display: "flex", alignItems: "center", gap: "10px", padding: "0 16px", borderBottom: `1px solid ${c.border}`, minWidth: 0 }}
      >
        <span style={{ fontSize: theme.fontSize.sm, color: c.textMuted }}>상태</span>
        <Chips
          size="sm"
          ariaLabel="상태로 거르기"
          options={CHIP_STATES.map((s) => ({ value: s, label: s ? STATE_LABEL[s] : "전체" }))}
          // 승인 대기가 켜져 있으면 상태 칩은 모두 꺼진 것으로
          value={pending ? undefined : state}
          onChange={(s) => pickState(s as ServerState | "")}
        />
        <span aria-hidden style={{ width: "1px", height: "16px", background: c.border, flex: "none" }} />
        <span title="에이전트가 자동 등록한 뒤 아직 승인 안 된 서버만">
          <Chips size="sm" ariaLabel="승인 대기만" options={[{ value: "pending", label: "승인 대기" }]} values={pending ? ["pending"] : []} onChange={togglePending} />
        </span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: theme.fontSize.sm, color: c.textMuted, whiteSpace: "nowrap" }}>1분마다 저절로 새로 고침</span>
        {view}
      </div>
    </>
  );
}
