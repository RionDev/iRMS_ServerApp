import { useThemeStore } from "@common/stores/themeStore";
import { useEffect, useState } from "react";
import { getServerSummary } from "../services/serverService";
import type { ServerSummary } from "../types/server";

interface ServerStatsProps {
  reloadKey?: number;
}

/** 상태 요약 — 전체 · 정상 · 경고·위험 · 미수신 · 오프라인 · 승인 대기 숫자 칸 한 줄 */
export function ServerStats({ reloadKey }: ServerStatsProps) {
  const { theme } = useThemeStore();
  const [s, setS] = useState<ServerSummary | null>(null);

  useEffect(() => {
    let mounted = true;
    getServerSummary().then((d) => mounted && setS(d)).catch(() => mounted && setS(null));
    return () => { mounted = false; };
  }, [reloadKey]);

  const cards: { label: string; value: number | null; tone?: string }[] = [
    { label: "전체 서버", value: s?.total ?? null },
    { label: "정상", value: s?.ok ?? null },
    { label: "경고 · 위험", value: s ? s.warning + s.danger : null, tone: s && s.warning + s.danger > 0 ? theme.colors.warningSoftText : undefined },
    { label: "미수신", value: s?.unreported ?? null, tone: s && s.unreported > 0 ? theme.colors.dangerSoftText : undefined },
    { label: "오프라인 (꺼 둔 장비)", value: s?.offline ?? null },
    { label: "승인 대기", value: s?.pending ?? null, tone: s && s.pending > 0 ? theme.colors.warningSoftText : undefined },
  ];

  // 숫자 칸 한 줄(56px) — 맵 · 표 둘 다 위에 둔다. 칩에는 건수를 넣지 않는다
  return (
    <div data-guide="server-stats" style={{ display: "grid", gridTemplateColumns: `repeat(${cards.length}, minmax(0, 1fr))`, gap: "12px", flex: "0 0 56px" }}>
      {cards.map((c) => (
        <div
          key={c.label}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            padding: "0 16px",
            backgroundColor: theme.colors.surface,
            border: `1px solid ${theme.colors.border}`,
            borderRadius: theme.radius.lg,
            fontSize: theme.fontSize.sm,
            color: theme.colors.textSecondary,
            minWidth: 0,
          }}
        >
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.label}</span>
          <b style={{ fontSize: "20px", fontWeight: 600, color: c.tone ?? theme.colors.text, fontVariantNumeric: "tabular-nums" }}>{c.value ?? "-"}</b>
        </div>
      ))}
    </div>
  );
}
