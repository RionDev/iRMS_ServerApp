import { type TableColumn } from "@common/components/BaseTable";
import { Chip } from "@common/components/StatusBadge";
import { useThemeStore } from "@common/stores/themeStore";
import { useMemo } from "react";
import type { Server } from "../types/server";
import { serverTitle, stateReasons, timeAgo } from "../utils/format";
import { HoverCard } from "./HoverCard";
import { Meter } from "./Meter";
import { StateBadge, stateColor } from "./StateBadge";

const MONO = "ui-monospace, Menlo, Consolas, monospace";

/**
 * 서버 목록 표 칸 6개 — 상태 · 이름 · IP · 용도 · 자원(CPU · 메모리 · 디스크 한 칸) · 마지막 수신.
 * 팀 · OS 는 상세 서랍에 있다. 이름이 남는 폭, 나머지는 고정 폭.
 */
export function useServerColumns(): TableColumn<Server>[] {
  const { theme } = useThemeStore();
  const muted = { color: theme.colors.textMuted };
  return useMemo<TableColumn<Server>[]>(
    () => [
      {
        key: "state",
        label: "상태",
        width: "108px",
        // 경고 · 위험이면 배지에 마우스를 올렸을 때 사유 카드 (상세 화면과 같은 규칙)
        render: (s) => {
          const bad = s.state === "warning" || s.state === "danger";
          const color = stateColor(theme, s.state);
          const card = bad ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, marginBottom: 6 }}>
                {s.state === "danger" ? "위험" : "경고"} 사유
              </div>
              <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 4 }}>
                {stateReasons(s).map((r) => (
                  <li key={r} style={{ display: "flex", gap: 6, alignItems: "baseline" }}>
                    <span style={{ color, flex: "none" }}>•</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
              <div style={{ ...muted, marginTop: 6 }}>줄을 누르면 상세가 열립니다</div>
            </>
          ) : undefined;
          return (
            <HoverCard content={card}>
              <StateBadge server={s} />
            </HoverCard>
          );
        },
      },
      {
        key: "hostname",
        label: "이름",
        render: (s) => (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0, maxWidth: "100%" }}>
            <b style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis" }} title={s.hostname ?? undefined}>
              {serverTitle(s)}
            </b>
            {s.status === 1 && <Chip title="에이전트가 자동 등록한 뒤 아직 승인 안 된 서버">승인 대기</Chip>}
          </span>
        ),
      },
      { key: "ip", label: "IP", width: "160px", render: (s) => <span style={{ fontFamily: MONO }}>{s.ip}</span> },
      {
        key: "purpose",
        label: "용도",
        width: "200px",
        muted: true,
        render: (s) => (s.purpose ? <span title={s.purpose}>{s.purpose}</span> : <span style={muted}>-</span>),
      },
      {
        key: "resource",
        label: "CPU · 메모리 · 디스크",
        width: "260px",
        render: (s) =>
          !s.online && s.disk_used_pct == null ? (
            <span style={muted}>-</span>
          ) : (
            <span style={{ display: "flex", gap: 10 }} title={`CPU ${s.online ? `${s.cpu_pct ?? "-"}%` : "-"} · 메모리 ${s.online ? `${s.mem_pct ?? "-"}%` : "-"} · 디스크 ${s.disk_used_pct ?? "-"}%`}>
              {s.online ? <Meter compact value={s.cpu_pct} /> : <Dash />}
              {s.online ? <Meter compact value={s.mem_pct} /> : <Dash />}
              <Meter compact value={s.disk_used_pct} />
            </span>
          ),
      },
      { key: "updated_at", label: "마지막 수신", width: "96px", muted: true, render: (s) => (s.first_seen_at ? timeAgo(s.updated_at) : <span style={muted}>-</span>) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [theme],
  );
}

function Dash() {
  const { theme } = useThemeStore();
  return <span style={{ flex: 1, textAlign: "right", color: theme.colors.textMuted, fontSize: theme.fontSize.sm }}>-</span>;
}
