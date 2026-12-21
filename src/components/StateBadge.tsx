import { StatusBadge, type StatusTone } from "@common/components/StatusBadge";
import { useThemeStore } from "@common/stores/themeStore";
import type { Theme } from "@common/styles/theme";
import type { Server, ServerState } from "../types/server";
import { STATE_LABEL, unreportedLabel } from "../utils/format";

/** 목업 .badge: 상태별 색 (정상=success, 경고=warning, 위험=danger, 오프라인·미수신=muted) */
export function stateColor(theme: Theme, state: ServerState): string {
  switch (state) {
    case "ok": return theme.colors.success;
    case "warning": return theme.colors.warning;
    case "danger": return theme.colors.danger;
    default: return theme.colors.textMuted;
  }
}

interface StateBadgeProps {
  server?: Server;
  state?: ServerState;
  label?: string;
}

const TONE: Record<ServerState, StatusTone> = { ok: "success", warning: "warning", danger: "danger", offline: "muted", unreported: "muted" };

/** 상태 배지 — 공통 StatusBadge(연한 바탕 + 점). 미수신만 점선 테두리를 둘러 오프라인과 가른다 */
export function StateBadge({ server, state, label }: StateBadgeProps) {
  const { theme } = useThemeStore();
  const st = server?.state ?? state ?? "unreported";
  const text = label ?? (server ? unreportedLabel(server) : STATE_LABEL[st]);
  const badge = <StatusBadge tone={TONE[st]}>{text}</StatusBadge>;
  if (st !== "unreported") return badge;
  return (
    <span style={{ display: "inline-flex", borderRadius: "999px", outline: `1px dashed ${theme.colors.textMuted}`, outlineOffset: "-1px", verticalAlign: "middle" }}>{badge}</span>
  );
}
