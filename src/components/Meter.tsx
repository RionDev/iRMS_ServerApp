import { useThemeStore } from "@common/stores/themeStore";

interface MeterProps {
  value: number | null | undefined;
  /** 경고 임계 (기본 90 — BE CPU/MEM/DISK 와 동일) */
  warn?: number;
  /** 위험 임계 (기본 95) */
  danger?: number;
  width?: number | string;
  /** 표 한 칸에 셋을 나란히 — 짧은 막대(24px) + 숫자 */
  compact?: boolean;
}

/** 목업 .meter: 트랙 + 채움 + 숫자. 값이 없으면 "-" */
export function Meter({ value, warn = 90, danger = 95, width = 96, compact = false }: MeterProps) {
  const { theme } = useThemeStore();
  if (value == null) return <span style={{ color: theme.colors.textMuted }}>-</span>;
  const v = Math.max(0, Math.min(100, value));
  const color = v >= danger ? theme.colors.danger : v >= warn ? theme.colors.warning : theme.colors.primary;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: compact ? "6px" : "8px", width: compact ? undefined : width, flex: compact ? 1 : undefined, justifyContent: compact ? "flex-end" : undefined, minWidth: 0 }}>
      <span
        style={{
          flex: compact ? "0 0 24px" : 1,
          height: "6px",
          borderRadius: "3px",
          backgroundColor: theme.colors.surfaceMuted,
          overflow: "hidden",
        }}
      >
        <span style={{ display: "block", height: "100%", width: `${v}%`, backgroundColor: color, borderRadius: "3px" }} />
      </span>
      <span style={{ fontSize: theme.fontSize.sm, minWidth: compact ? "30px" : "34px", textAlign: "right", fontVariantNumeric: "tabular-nums", ...(v >= warn ? { color: v >= danger ? theme.colors.dangerSoftText : theme.colors.warningSoftText, fontWeight: 600 } : {}) }}>
        {Math.round(v)}%
      </span>
    </span>
  );
}
