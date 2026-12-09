/**
 * 위치 맵 배치 — 설치 위치(location) 값을 그대로 쓴다. 라이브러리 없이 계산만 한다.
 *
 * 관계: 서버의 위치가 **다른 서버의 IP** 면 그 서버(ESXi 등 호스트) 위의 VM 으로 보고 호스트에 잇는다.
 * 아니면 위치 글자 그대로가 하나의 묶음(허브)이다. 비어 있으면 "위치 미지정".
 *   예) Server Room ─ ESXi Server 02(192.168.100.10) ─ iRMS API Server(위치 192.168.100.10)
 *
 * 배치:
 * - 묶음 하나 = 가운데 노드(허브 또는 호스트) + 둘레의 서버(해바라기 씨 배열) + 그 바깥의 하위 묶음(호스트)
 * - 볼 일이 있는 서버(위험 → 경고 → 미수신 → 오프라인)가 가운데에 가깝고 정상은 바깥
 * - 하위 묶음 · 최상위 묶음은 큰 것부터, 겹치지 않는 가장 가까운 자리에 놓는다 (세로를 무겁게 재서 가로로 퍼진다)
 * - 난수 없음 → 같은 목록이면 항상 같은 모양
 */
import type { Server, ServerState } from "../types/server";

export const NO_LOCATION = "위치 미지정";

export type MapNodeKind = "hub" | "host" | "server";

export interface MapNode {
  id: string;
  kind: MapNodeKind;
  /** hub 는 null */
  server: Server | null;
  label: string;
  x: number;
  y: number;
  r: number;
  /** 아래에 매달린 서버 수 (hub · host) */
  childCount: number;
  parentId: string | null;
}

export interface MapEdge {
  from: string;
  to: string;
  /** 호스트 → VM 연결 */
  vm: boolean;
}

export interface LocationLayout {
  nodes: MapNode[];
  edges: MapEdge[];
  /** 묶음 테두리 (허브 · 호스트 기준) — 바탕에 옅게 깐다 */
  areas: { id: string; x: number; y: number; R: number; kind: MapNodeKind }[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

const STATE_ORDER: Record<ServerState, number> = { danger: 0, warning: 1, unreported: 2, offline: 3, ok: 4 };
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** 서버 사이 간격 (이름표 공간 포함) */
const SPACING = 50;
/** 이름표 글자 폭 (10.5px 기준, 한글은 더 넓다) */
export function textWidth(t: string, fs: number): number {
  let w = 0;
  for (const ch of t) w += ch.charCodeAt(0) > 0x1100 ? fs * 0.98 : fs * 0.56;
  return w;
}
const LABEL_MAX = 20;
const clipLabel = (t: string) => (t.length > LABEL_MAX ? t.slice(0, LABEL_MAX - 1) + "…" : t);

/** 노드 + 아래 이름표를 감싸는 상자의 반폭 · 반높이 · 가운데 y 보정 */
function box(n: MapNode) {
  const hw = Math.max(n.r, textWidth(clipLabel(n.label), 10.5) / 2) + 8;
  const hh = (n.r + 16) / 2 + 4;
  return { hw, hh, dy: 8 };
}

/** 겹친 상자를 덜 겹친 축으로 밀어낸다. 가운데 노드(첫 번째)는 고정 */
function separate(nodes: MapNode[], fixedR: number) {
  for (let it = 0; it < 240; it += 1) {
    let hit = false;
    for (let i = 1; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i]; const b = nodes[j];
        const ba = box(a); const bb = box(b);
        const dx = b.x - a.x; const dy = b.y + bb.dy - (a.y + ba.dy);
        const ox = ba.hw + bb.hw - Math.abs(dx);
        const oy = ba.hh + bb.hh - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        hit = true;
        if (ox < oy) { const s = (ox / 2 + 0.5) * (dx < 0 ? -1 : 1); a.x -= s; b.x += s; }
        else { const s = (oy / 2 + 0.5) * (dy < 0 ? -1 : 1); a.y -= s; b.y += s; }
      }
    }
    // 가운데 노드 · 그 이름표 자리는 비워 둔다 (가운데는 움직이지 않고 다른 노드만 민다)
    const c0 = nodes[0];
    const cb = c0.kind === "hub"
      ? { hw: textWidth(c0.label, 13) / 2 + 30, hh: 18, dy: 0 }
      : { hw: textWidth(c0.label, 12) / 2 + 34, hh: (c0.r + 22) / 2 + 4, dy: 9 };
    for (let i = 1; i < nodes.length; i += 1) {
      const n = nodes[i];
      const d = Math.hypot(n.x, n.y);
      if (d < fixedR) { const k = d === 0 ? 1 : fixedR / d; n.x = d === 0 ? fixedR : n.x * k; n.y *= d === 0 ? 0 : k; hit = true; }
      const bn = box(n);
      const dx = n.x - c0.x; const dy = n.y + bn.dy - (c0.y + cb.dy);
      const ox = cb.hw + bn.hw - Math.abs(dx);
      const oy = cb.hh + bn.hh - Math.abs(dy);
      if (ox > 0 && oy > 0) {
        hit = true;
        if (ox < oy) n.x += (ox + 0.5) * (dx < 0 ? -1 : 1);
        else n.y += (oy + 0.5) * (dy < 0 ? -1 : 1);
      }
    }
    if (!hit) break;
  }
}
const CENTER_GAP: Record<MapNodeKind, number> = { hub: 58, host: 48, server: 0 };
const AREA_PAD = 30;
const GAP = 26;
const Y_WEIGHT = 1.8;

export const HUB_R = 9;
export const HOST_R = 10;
export function serverRadius(s: Server): number {
  return s.state === "danger" || s.state === "warning" ? 7.5 : 6;
}

export function locationKey(s: Server): string {
  return (s.location ?? "").trim() || NO_LOCATION;
}

export function nodeLabel(s: Server): string {
  return s.name || s.hostname || s.ip;
}

/** 배치를 다시 계산할지 가르는 열쇠 — 위치 · 이름 · 상태가 같으면 그대로 둔다 */
export function layoutKey(servers: Server[]): string {
  return servers
    .map((s) => `${s.idx}:${s.ip}:${locationKey(s)}:${nodeLabel(s)}:${s.state}`)
    .sort()
    .join("|");
}

interface Cluster {
  /** 가운데 노드 기준 상대 좌표 */
  nodes: MapNode[];
  edges: MapEdge[];
  areas: LocationLayout["areas"];
  R: number;
}

const byState = (a: Server, b: Server) =>
  STATE_ORDER[a.state] - STATE_ORDER[b.state] || nodeLabel(a).localeCompare(nodeLabel(b), "ko") || a.idx - b.idx;

const shift = (c: Cluster, dx: number, dy: number) => {
  for (const n of c.nodes) { n.x += dx; n.y += dy; }
  for (const a of c.areas) { a.x += dx; a.y += dy; }
};

/** 가운데에서 바깥으로 나선을 따라 가며 놓을 자리를 찾는다. taken 은 이미 차지한 원들 */
function findSpot(taken: { x: number; y: number; R: number }[], R: number, minDist: number): { x: number; y: number } {
  let best: { x: number; y: number; d: number } | null = null;
  for (let step = 0; step < 6000; step += 1) {
    const rad = minDist + 5 * Math.sqrt(step) * 3;
    const ang = step * GOLDEN;
    const x = Math.cos(ang) * rad;
    const y = Math.sin(ang) * rad;
    if (!taken.every((t) => Math.hypot(t.x - x, t.y - y) >= t.R + R + GAP)) continue;
    const d = Math.hypot(x, y * Y_WEIGHT);
    if (!best || d < best.d) best = { x, y, d };
    if (rad > best.d + R * 2) break;
  }
  return best ?? { x: 0, y: 0 };
}

function buildCluster(center: MapNode, children: Server[], kidsOf: (s: Server) => Server[]): Cluster {
  const leaves = children.filter((s) => kidsOf(s).length === 0).sort(byState);
  const hosts = children.filter((s) => kidsOf(s).length > 0);
  const nodes: MapNode[] = [center];
  const edges: MapEdge[] = [];
  const areas: LocationLayout["areas"] = [];

  const gap = CENTER_GAP[center.kind];
  leaves.forEach((s, i) => {
    const dist = gap + SPACING * Math.sqrt(i + 0.5) * 0.82;
    const ang = i * GOLDEN - Math.PI / 2;
    nodes.push({ id: `s${s.idx}`, kind: "server", server: s, label: nodeLabel(s), x: Math.cos(ang) * dist, y: Math.sin(ang) * dist, r: serverRadius(s), childCount: 0, parentId: center.id });
    edges.push({ from: center.id, to: `s${s.idx}`, vm: center.kind === "host" });
  });
  separate(nodes, gap * 0.8);
  const inner = nodes.reduce((m, n) => Math.max(m, Math.hypot(n.x, n.y)), gap * 0.6) + AREA_PAD * 0.6;

  // 하위 묶음(호스트) — 큰 것부터, 서버 무리 바로 바깥
  const subs = hosts
    .map((h) => {
      const hostNode: MapNode = { id: `s${h.idx}`, kind: "host", server: h, label: nodeLabel(h), x: 0, y: 0, r: HOST_R, childCount: kidsOf(h).length, parentId: center.id };
      return buildCluster(hostNode, kidsOf(h), kidsOf);
    })
    .sort((a, b) => b.R - a.R || a.nodes[0].label.localeCompare(b.nodes[0].label, "ko"));
  const taken = [{ x: 0, y: 0, R: inner }];
  for (const sub of subs) {
    const spot = findSpot(taken, sub.R, inner + sub.R);
    shift(sub, spot.x, spot.y);
    taken.push({ x: spot.x, y: spot.y, R: sub.R });
    nodes.push(...sub.nodes);
    edges.push(...sub.edges, { from: center.id, to: sub.nodes[0].id, vm: center.kind === "host" });
    areas.push(...sub.areas);
  }
  const R = taken.reduce((m, t) => Math.max(m, Math.hypot(t.x, t.y) + t.R), inner) + (subs.length ? 6 : 0);
  areas.unshift({ id: center.id, x: 0, y: 0, R: subs.length ? inner : R, kind: center.kind });
  return { nodes, edges, areas, R };
}

export function layoutLocations(all: Server[]): LocationLayout {
  const byIp = new Map(all.map((s) => [s.ip, s]));
  // 부모 = 위치 값이 IP 인 다른 서버. 순환이면 끊고 위치 글자 묶음으로
  const parentOf = new Map<number, Server | null>();
  for (const s of all) {
    const p = byIp.get(locationKey(s));
    parentOf.set(s.idx, p && p.idx !== s.idx ? p : null);
  }
  for (const s of all) {
    const seen = new Set<number>([s.idx]);
    let cur = parentOf.get(s.idx);
    while (cur) {
      if (seen.has(cur.idx)) { parentOf.set(s.idx, null); break; }
      seen.add(cur.idx);
      cur = parentOf.get(cur.idx) ?? null;
    }
  }
  const kids = new Map<number, Server[]>();
  const roots = new Map<string, Server[]>();
  for (const s of all) {
    const p = parentOf.get(s.idx);
    if (p) kids.set(p.idx, [...(kids.get(p.idx) ?? []), s]);
    else roots.set(locationKey(s), [...(roots.get(locationKey(s)) ?? []), s]);
  }
  const kidsOf = (s: Server) => kids.get(s.idx) ?? [];
  const total = (s: Server): number => 1 + kidsOf(s).reduce((n, k) => n + total(k), 0);

  const clusters = [...roots.entries()]
    .map(([key, list]) => {
      const hub: MapNode = { id: `h:${key}`, kind: "hub", server: null, label: key, x: 0, y: 0, r: HUB_R, childCount: list.reduce((n, s) => n + total(s), 0), parentId: null };
      return { key, c: buildCluster(hub, list, kidsOf) };
    })
    .sort((a, b) => Number(a.key === NO_LOCATION) - Number(b.key === NO_LOCATION) || b.c.R - a.c.R || a.key.localeCompare(b.key, "ko"));

  const nodes: MapNode[] = [];
  const edges: MapEdge[] = [];
  const areas: LocationLayout["areas"] = [];
  const taken: { x: number; y: number; R: number }[] = [];
  for (const { c } of clusters) {
    const spot = taken.length ? findSpot(taken, c.R, 0) : { x: 0, y: 0 };
    shift(c, spot.x, spot.y);
    taken.push({ x: spot.x, y: spot.y, R: c.R });
    nodes.push(...c.nodes);
    edges.push(...c.edges);
    areas.push(...c.areas);
  }
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const pad = 60;
  return {
    nodes,
    edges,
    areas,
    bounds: { minX: Math.min(...xs, 0) - pad, maxX: Math.max(...xs, 0) + pad, minY: Math.min(...ys, 0) - pad, maxY: Math.max(...ys, 0) + pad },
  };
}
