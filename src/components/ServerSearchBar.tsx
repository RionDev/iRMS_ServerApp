import { SearchBar } from "@common/components/SearchBar";
import { SearchInput } from "@common/components/SearchInput";
import { SearchSelect } from "@common/components/SearchSelect";
import { useThemeStore } from "@common/stores/themeStore";
import { useState } from "react";
import type { ServerListQuery, ServerState } from "../types/server";
import { STATE_LABEL } from "../utils/format";

export type ServerFilters = ServerListQuery;

interface ServerSearchBarProps {
  onSearch: (filters: ServerFilters) => void;
  state: ServerState | "";
  onStateChange: (s: ServerState | "") => void;
  /** 검색바 오른쪽 끝에 붙는 버튼들 (새로고침·서버 등록) */
  actions?: React.ReactNode;
}

const CHIP_STATES: (ServerState | "")[] = ["", "ok", "warning", "danger", "offline", "unreported"];

/** OS + 호스트명/IP 검색 → 아래 상태 칩 */
export function ServerSearchBar({ onSearch, state, onStateChange, actions }: ServerSearchBarProps) {
  const { theme } = useThemeStore();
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

  return (
    <div>
      <SearchBar
        guide="server-search"
        onSearch={() => onSearch(build())}
        onReset={() => { setOs(""); setQ(""); setTeam(""); setPending(false); onSearch({}); }}
      >
        <SearchSelect value={team} onChange={(e) => setTeam(e.target.value)} aria-label="팀" style={{ width: "130px" }}>
          <option value="">팀 전체</option>
          <option value="ENGINE">Engine</option>
          <option value="ANALYST">Analyst</option>
        </SearchSelect>
        <SearchInput placeholder="OS (예: Ubuntu, Windows)" value={os} onChange={(e) => setOs(e.target.value)} aria-label="OS" style={{ width: "180px" }} />
        <SearchInput placeholder="이름, 호스트명, IP, 용도로 검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="검색" style={{ flex: 1 }} />
      </SearchBar>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", gap: "8px" }}>
        <div data-guide="server-chips" style={{ display: "flex", gap: "6px" }}>
          <button type="button" onClick={() => { const v = !pending; setPending(v); const f = build(); if (v) f.pending = true; else delete f.pending; onSearch(f); if (v && state) onStateChange(""); }} title="에이전트가 자동 등록한 뒤 아직 승인 안 된 서버만" style={{ padding: "4px 12px", borderRadius: "999px", border: `1px solid ${pending ? theme.colors.warning : theme.colors.border}`, backgroundColor: pending ? theme.colors.warning : theme.colors.surface, color: pending ? "#fff" : theme.colors.text, fontSize: theme.fontSize.sm, fontFamily: theme.fontFamily, cursor: "pointer" }}>승인 대기</button>
          {CHIP_STATES.map((s) => {
            const on = !pending && state === s;   // 승인 대기가 켜져 있으면 상태 칩은 모두 꺼진 것으로
            return (
              <button
                key={s || "all"}
                type="button"
                onClick={() => { if (pending) { setPending(false); const f = build(); delete f.pending; onSearch(f); } onStateChange(s); }}
                style={{
                  padding: "4px 12px",
                  borderRadius: "999px",
                  border: `1px solid ${on ? theme.colors.primary : theme.colors.border}`,
                  backgroundColor: on ? theme.colors.primary : theme.colors.surface,
                  color: on ? theme.colors.primaryText : theme.colors.text,
                  fontSize: theme.fontSize.sm,
                  fontFamily: theme.fontFamily,
                  cursor: "pointer",
                }}
              >
                {s ? STATE_LABEL[s] : "전체"}
              </button>
            );
          })}
        </div>
        <div data-guide="server-actions" style={{ display: "flex", gap: "8px", alignItems: "center" }}>{actions}</div>
      </div>
    </div>
  );
}
