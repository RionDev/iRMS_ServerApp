import { Button } from "@common/components/Button";
import { useThemeStore } from "@common/stores/themeStore";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Server, ServerState } from "../types/server";
import { STATE_LABEL, stateReasons, timeAgo } from "../utils/format";
import { layoutKey, layoutLocations, textWidth, type MapNode } from "../utils/locationLayout";
import { stateColor } from "./StateBadge";

interface ServerMapProps {
  /** 배치에 쓰는 전체 서버 */
  servers: Server[];
  /** 검색 · 상태 칩에 맞는 서버. null 이면 거르지 않음 — 안 맞는 서버는 흐리게 */
  match: ReadonlySet<number> | null;
  onSelect: (s: Server) => void;
  loading?: boolean;
}

interface View { x: number; y: number; k: number }

const mix = (a: string, pct: number, b: string) => `color-mix(in srgb, ${a} ${pct}%, ${b})`;
const MIN_K = 0.35;
const MAX_K = 3;
const FIT_PAD = 28;
const LEGEND: ServerState[] = ["ok", "warning", "danger", "unreported", "offline"];
const MONO = "ui-monospace, Menlo, Consolas, monospace";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * 서버 맵 — 설치 위치로 묶은 관계망. 위치(허브) → 서버, 호스트(ESXi 등) → VM 을 선으로 잇는다.
 * 노드 색은 상태, 누르면 목록과 같은 상세 드로어. 끌어서 이동 · 휠로 확대.
 * 화면 좌표로 그린다(확대해도 노드 · 글씨 크기가 거의 그대로).
 */
export function ServerMap({ servers, match, onSelect, loading }: ServerMapProps) {
  const { theme, isDarkMode } = useThemeStore();
  const c = theme.colors;
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ sx: number; sy: number; vx: number; vy: number; moved: boolean } | null>(null);

  const key = layoutKey(servers);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const layout = useMemo(() => layoutLocations(servers), [key]);
  // 상태 값은 배치와 따로 최신으로 (배치 열쇠에 상태가 들어 있지만, CPU 같은 값은 매번 바뀐다)
  const latest = useMemo(() => new Map(servers.map((s) => [s.idx, s])), [servers]);
  const byId = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);
  const areaOf = useMemo(() => new Map(layout.areas.map((a) => [a.id, a])), [layout]);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    if (!size.w || !size.h) return;
    const b = layout.bounds;
    const bw = b.maxX - b.minX;
    const bh = b.maxY - b.minY;
    const k = Math.min(MAX_K, Math.max(MIN_K, Math.min((size.w - FIT_PAD * 2) / bw, (size.h - FIT_PAD * 2) / bh)));
    setView({ k, x: size.w / 2 - ((b.minX + b.maxX) / 2) * k, y: size.h / 2 - ((b.minY + b.maxY) / 2) * k });
  }, [layout, size.w, size.h]);

  // 처음 · 서버 구성이 바뀔 때 · 화면 크기가 바뀔 때 맞춤
  useEffect(() => { fit(); }, [fit]);

  // 휠 확대 — passive 가 아니어야 페이지 스크롤을 막을 수 있다
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      setView((v) => {
        if (!v) return v;
        const k = Math.min(MAX_K, Math.max(MIN_K, v.k * Math.exp(-e.deltaY * 0.0015)));
        return { k, x: mx - ((mx - v.x) / v.k) * k, y: my - ((my - v.y) / v.k) * k };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // 올린 노드와 이어진 것들 (부모 줄기 + 아래 전부)
  const lit = useMemo(() => {
    if (!hover) return null;
    const set = new Set<string>([hover]);
    let p = byId.get(hover)?.parentId ?? null;
    while (p) { set.add(p); p = byId.get(p)?.parentId ?? null; }
    const stack = [hover];
    while (stack.length) {
      const id = stack.pop()!;
      for (const n of layout.nodes) if (n.parentId === id && !set.has(n.id)) { set.add(n.id); stack.push(n.id); }
    }
    return set;
  }, [hover, byId, layout]);

  const pal = useMemo(() => ({
    bg: isDarkMode ? mix(c.pageBackground, 55, c.sidebarBackground) : mix(c.pageBackground, 65, c.surface),
    hubArea: isDarkMode ? mix(c.primaryHover, 9, "transparent") : mix(c.primary, 5, "transparent"),
    hubStroke: mix(c.primary, isDarkMode ? 30 : 22, "transparent"),
    hostArea: isDarkMode ? mix(c.text, 5, "transparent") : mix(c.text, 3.5, "transparent"),
    hostStroke: mix(c.textMuted, 35, "transparent"),
    edge: mix(c.textMuted, isDarkMode ? 45 : 55, "transparent"),
    vmEdge: mix(c.primaryHover, isDarkMode ? 55 : 45, "transparent"),
    label: mix(c.text, 78, c.textMuted),
  }), [c, isDarkMode]);

  // 맵 아래 범례 띠 40px — 맵 위에 겹치지 않는다. 조작 안내 · 맞춤도 여기
  const legend = (
    <div aria-label="범례" style={{
      flex: "0 0 40px", display: "flex", alignItems: "center", gap: 14, padding: "0 16px", borderTop: `1px solid ${c.border}`,
      fontSize: theme.fontSize.sm, color: c.textSecondary, whiteSpace: "nowrap", overflow: "hidden", background: c.surface,
    }}>
      {LEGEND.map((st) => (
        <span key={st} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <svg width="12" height="12" aria-hidden>
            <circle cx="6" cy="6" r="4.5"
              fill={st === "unreported" ? "none" : st === "offline" ? mix(c.textMuted, 70, c.text) : stateColor(theme, st)}
              stroke={st === "unreported" ? c.textMuted : "none"} strokeDasharray={st === "unreported" ? "2 2" : undefined} strokeWidth={1.4} />
          </svg>
          {STATE_LABEL[st]}
        </span>
      ))}
      <span style={{ width: 1, height: 14, background: c.border, flex: "none" }} />
      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
        <svg width="16" height="12" aria-hidden><circle cx="8" cy="6" r="3.5" fill={c.textMuted} /><circle cx="8" cy="6" r="5.5" fill="none" stroke={c.textMuted} strokeWidth={1} /></svg>
        호스트 — 위치가 이 서버 IP 인 VM 을 묶음
      </span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
        <svg width="18" height="2" aria-hidden><line x1="0" y1="1" x2="18" y2="1" stroke={pal.vmEdge} strokeWidth={2} /></svg>
        호스트 → VM
      </span>
      <span style={{ marginLeft: "auto", color: c.textMuted, overflow: "hidden", textOverflow: "ellipsis" }}>휠 확대 · 끌어 이동 · 위치 이름표를 누르면 그 묶음으로</span>
      <Button type="button" variant="secondary" size="sm" onClick={fit}>맞춤</Button>
    </div>
  );
  const outer: CSSProperties = { display: "flex", flexDirection: "column", flex: 1, minHeight: 0, minWidth: 0 };

  if (!view) {
    return (
      <div style={outer}>
        <div ref={wrap} style={{ ...frame(pal.bg), display: "grid", placeItems: "center", color: c.textMuted }}>{loading ? "불러오는 중…" : ""}</div>
        {legend}
      </div>
    );
  }

  const sx = (n: { x: number }) => n.x * view.k + view.x;
  const sy = (n: { y: number }) => n.y * view.k + view.y;
  // 확대해도 노드는 덜 커지게
  const ns = Math.min(1.35, Math.max(0.75, Math.sqrt(view.k)));
  const showNames = view.k >= 0.55;
  const dimmed = (n: MapNode) => {
    if (lit) return !lit.has(n.id);
    if (match && n.server) return !match.has(n.server.idx);
    return false;
  };
  const hoverNode = hover ? byId.get(hover) : undefined;
  const hoverServer = hoverNode?.server ? latest.get(hoverNode.server.idx) ?? hoverNode.server : null;

  const onDown = (e: React.PointerEvent) => {
    // 여기서 포인터를 잡으면 클릭이 노드가 아닌 바탕으로 가서 상세가 안 열린다 — 실제로 끌기 시작할 때만 잡는다
    drag.current = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const rect = wrap.current?.getBoundingClientRect();
    if (rect) setTip({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    d.moved = true;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setHover(null);
    setView({ ...view, x: d.vx + dx, y: d.vy + dy });
  };
  const onUp = () => { setTimeout(() => { drag.current = null; }, 0); };
  const click = (n: MapNode) => {
    if (drag.current?.moved) return;
    setHover(null);
    if (n.server) { onSelect(latest.get(n.server.idx) ?? n.server); return; }
    // 위치(허브)를 누르면 그 묶음으로 확대
    const area = layout.areas.find((a) => a.id === n.id);
    if (!area || !size.w) return;
    const k = Math.min(MAX_K, Math.max(MIN_K, Math.min(size.w, size.h) / (area.R * 2 + 80)));
    setView({ k, x: size.w / 2 - area.x * k, y: size.h / 2 - area.y * k });
  };

  const colorOf = (s: Server) => (s.state === "offline" ? mix(c.textMuted, 70, c.text) : stateColor(theme, s.state));

  return (
    <div style={outer}>
    <div ref={wrap} data-guide="server-map" style={frame(pal.bg)}>
      <svg
        width={size.w}
        height={size.h}
        style={{ display: "block", cursor: drag.current?.moved ? "grabbing" : "grab", touchAction: "none", userSelect: "none" }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={() => { setTip(null); }}
      >
        <style>{`
          .sm-pulse { animation: sm-pulse 2.2s ease-out infinite; transform-box: fill-box; transform-origin: center; }
          @keyframes sm-pulse { 0% { transform: scale(0.8); opacity: 0.7; } 100% { transform: scale(2.1); opacity: 0; } }
          .sm-node { cursor: pointer; outline: none; }
          .sm-node:focus-visible .sm-ring { stroke: ${c.primaryHover}; stroke-width: 2; }
          @media (prefers-reduced-motion: reduce) { .sm-pulse { animation: none; opacity: 0; } }
        `}</style>

        {/* 묶음 바탕 */}
        {layout.areas.map((a) => (
          <circle
            key={`a-${a.id}`}
            cx={sx(a)} cy={sy(a)} r={a.R * view.k}
            fill={a.kind === "hub" ? pal.hubArea : pal.hostArea}
            stroke={a.kind === "hub" ? pal.hubStroke : pal.hostStroke}
            strokeWidth={1}
            strokeDasharray={a.kind === "host" ? "3 4" : undefined}
            opacity={lit && !lit.has(a.id) ? 0.4 : 1}
          />
        ))}

        {/* 선 */}
        {layout.edges.map((e) => {
          const a = byId.get(e.from)!;
          const b = byId.get(e.to)!;
          const on = lit ? lit.has(e.from) && lit.has(e.to) : !dimmed(b);
          // 하위 묶음(호스트)으로 가는 선은 부모 묶음 테두리에서 시작한다 — 묶음 안 서버 위를 지나지 않게
          let x1 = sx(a);
          let y1 = sy(a);
          if (b.kind === "host") {
            const area = areaOf.get(a.id);
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            if (area && len > area.R) {
              x1 = sx({ x: a.x + ((b.x - a.x) / len) * area.R });
              y1 = sy({ y: a.y + ((b.y - a.y) / len) * area.R });
            }
          }
          return (
            <line
              key={`e-${e.from}-${e.to}`}
              x1={x1} y1={y1} x2={sx(b)} y2={sy(b)}
              stroke={e.vm ? pal.vmEdge : pal.edge}
              strokeWidth={(lit && on ? 1.6 : 1) * (b.kind === "host" ? 1.6 : 1)}
              strokeOpacity={on ? 1 : 0.25}
            />
          );
        })}

        {/* 노드 */}
        {layout.nodes.map((n) => {
          const x = sx(n);
          const y = sy(n);
          const dim = dimmed(n);
          const s = n.server ? latest.get(n.server.idx) ?? n.server : null;
          const r = n.r * ns;
          const color = s ? colorOf(s) : c.primary;
          const isHover = hover === n.id;
          const common = {
            className: "sm-node",
            tabIndex: 0,
            role: "button",
            "aria-label": s ? `${n.label} ${STATE_LABEL[s.state]}` : `${n.label} 위치, 서버 ${n.childCount}대`,
            onPointerEnter: () => { if (!drag.current) setHover(n.id); },
            onPointerLeave: () => setHover((h) => (h === n.id ? null : h)),
            onFocus: () => setHover(n.id),
            onBlur: () => setHover((h) => (h === n.id ? null : h)),
            onClick: () => click(n),
            onKeyDown: (ev: React.KeyboardEvent) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); click(n); } },
            style: { opacity: dim ? 0.22 : 1, transition: "opacity 120ms" } as CSSProperties,
          };

          if (n.kind === "hub") {
            const fs = 13 * Math.min(1.15, Math.max(0.85, ns));
            const text = `${n.label}`;
            const tw = textWidth(text, fs);
            const cw = textWidth(String(n.childCount), fs * 0.82);
            const w = tw + cw + 34;
            return (
              <g key={n.id} {...common} transform={`translate(${x},${y})`}>
                <rect className="sm-ring" x={-w / 2} y={-14 * ns} width={w} height={28 * ns} rx={14 * ns}
                  fill={isDarkMode ? mix(c.primary, 28, c.surface) : c.surface} stroke={c.primary} strokeWidth={isHover ? 2 : 1.2} />
                <text textAnchor="start" dominantBaseline="central" x={-w / 2 + 14} fontSize={fs} fontWeight={600} fill={c.text} fontFamily={theme.fontFamily}>{text}</text>
                <text textAnchor="end" dominantBaseline="central" x={w / 2 - 12} fontSize={fs * 0.82} fill={c.textMuted} fontFamily={theme.fontFamily}>{n.childCount}</text>
              </g>
            );
          }

          const unreported = s?.state === "unreported";
          const loud = s?.state === "danger";
          return (
            <g key={n.id} {...common} transform={`translate(${x},${y})`}>
              {loud && !dim && <circle className="sm-pulse" r={r} fill="none" stroke={color} strokeWidth={2} />}
              {n.kind === "host" && (
                <circle r={r + 4 * ns} fill="none" stroke={color} strokeWidth={1.2} strokeOpacity={0.55} strokeDasharray={unreported ? "2 3" : undefined} />
              )}
              <circle
                className="sm-ring"
                r={r}
                fill={unreported ? pal.bg : color}
                stroke={unreported ? color : isHover ? c.text : pal.bg}
                strokeWidth={unreported ? 1.6 : isHover ? 2 : 1.5}
                strokeDasharray={unreported ? "2.5 2.5" : undefined}
              />
              {(showNames || n.kind === "host" || isHover) && (
                <text
                  y={r + (n.kind === "host" ? 17 : 13) * Math.min(1.1, ns)}
                  textAnchor="middle"
                  fontSize={(n.kind === "host" ? 12 : 10.5) * Math.min(1.1, Math.max(0.9, ns))}
                  fontWeight={n.kind === "host" ? 600 : 400}
                  fill={n.kind === "host" ? c.text : pal.label}
                  fontFamily={theme.fontFamily}
                  paintOrder="stroke"
                  stroke={pal.bg}
                  strokeWidth={3}
                  strokeLinejoin="round"
                >
                  {isHover ? n.label : clip(n.label, n.kind === "host" ? 26 : 20)}
                  {n.kind === "host" && <tspan fill={c.textMuted} fontWeight={400}>{`  VM ${n.childCount}`}</tspan>}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {/* 올린 서버 카드 */}
      {hoverServer && tip && !drag.current?.moved && (
        <div style={{
          position: "absolute",
          left: Math.min(tip.x + 16, size.w - 268),
          top: Math.min(tip.y + 14, size.h - 170),
          width: 252,
          padding: "10px 12px",
          borderRadius: theme.radius.md,
          border: `1px solid ${c.border}`,
          background: c.surface,
          boxShadow: "0 6px 20px rgba(15,23,42,0.14)",
          fontSize: theme.fontSize.sm,
          color: c.text,
          pointerEvents: "none",
          zIndex: 2,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: theme.fontSize.base }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", flex: "none", background: colorOf(hoverServer) }} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{hoverNode!.label}</span>
          </div>
          <div style={{ color: c.textMuted, marginTop: 2, fontFamily: MONO }}>{hoverServer.ip}</div>
          <div style={{ marginTop: 6, display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 10, rowGap: 2 }}>
            <span style={{ color: c.textMuted }}>상태</span>
            <span style={{ color: colorOf(hoverServer), fontWeight: 500 }}>{STATE_LABEL[hoverServer.state]}</span>
            {hoverServer.purpose && <><span style={{ color: c.textMuted }}>용도</span><span>{hoverServer.purpose}</span></>}
            {hoverServer.os && <><span style={{ color: c.textMuted }}>OS</span><span>{hoverServer.os}</span></>}
            {hoverServer.online && (
              <><span style={{ color: c.textMuted }}>자원</span><span>CPU {hoverServer.cpu_pct ?? "-"}% · 메모리 {hoverServer.mem_pct ?? "-"}% · 디스크 {hoverServer.disk_used_pct ?? "-"}%</span></>
            )}
            {hoverNode!.kind === "host" && <><span style={{ color: c.textMuted }}>VM</span><span>{hoverNode!.childCount}대</span></>}
            {hoverServer.first_seen_at && <><span style={{ color: c.textMuted }}>마지막 수신</span><span>{timeAgo(hoverServer.updated_at)}</span></>}
          </div>
          {(hoverServer.state === "warning" || hoverServer.state === "danger") && (
            <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none", color: colorOf(hoverServer) }}>
              {stateReasons(hoverServer).map((r) => <li key={r}>• {r}</li>)}
            </ul>
          )}
        </div>
      )}

    </div>
    {legend}
    </div>
  );
}

/** 맵 칸 — 카드 안이라 테두리 · 둥근 모서리 없이 바탕만 */
function frame(bg: string): CSSProperties {
  return { position: "relative", flex: 1, minHeight: 0, background: bg, overflow: "hidden" };
}
