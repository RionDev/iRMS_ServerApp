/**
 * 서버 목록 CSV 내보내기 — 운영팀이 쓰던 sample.csv 와 같은 모양.
 *   열: IP, 이름, 팀, OS, 설치 위치, 사용 포트, 접근 허용 IP, 허용된 외부 IP, 담당자, 용도, 메모, 상태, CPU %, 메모리 %, 디스크 %, 마지막 수신
 *   여러 값(IP 목록·메모 줄바꿈)은 sample 처럼 한 칸 안에서 줄바꿈, 포트는 "HTTP 80, SSH 22" 콤마 구분, 빈 값은 "-"
 *   UTF-8 BOM — 한글 Windows Excel 에서 바로 열린다
 */
import type { Server } from "../types/server";
import { parseIpList } from "./iplist";
import { displayPort, parsePorts } from "./ports";
import { STATE_LABEL, serverTitle, teamLabel } from "./format";

export const CSV_HEADER = ["IP", "이름", "팀", "OS", "설치 위치", "사용 포트", "접근 허용 IP", "허용된 외부 IP", "담당자", "용도", "메모", "상태", "CPU %", "메모리 %", "디스크 %", "마지막 수신"];

const dash = (v: string | null | undefined) => (v && v.trim() ? v.trim() : "-");
const ipCell = (raw: string | null) => { const e = parseIpList(raw); return e.length ? e.map((x) => (x.note ? `${x.ip} (${x.note})` : x.ip)).join("\n") : "-"; };
const portCell = (raw: string | null) => { const e = parsePorts(raw); return e.length ? e.map((p) => (p.purpose ? `${p.purpose} ${displayPort(p.port)}` : displayPort(p.port))).join(", ") : "-"; };
const pct = (v: number | null | undefined) => (v == null ? "-" : String(v));
/** CSV 는 로캘과 무관하게 "2026-12-01 17:36:03" 고정 */
const ts = (iso: string | null | undefined) => { if (!iso) return "-"; const d = new Date(iso); if (isNaN(d.getTime())) return iso; const z = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; };

export function serverCsvRow(s: Server): string[] {
  return [
    s.ip,
    dash(s.name) === "-" ? serverTitle(s) : dash(s.name),
    s.teams != null ? teamLabel(s.teams) : "-",
    dash(s.os),
    dash(s.location),
    portCell(s.ports),
    ipCell(s.allowed_ips),
    ipCell(s.outbound_ips),
    dash(s.manager),
    dash(s.purpose),
    dash(s.description),
    s.status === 1 ? "승인 대기" : STATE_LABEL[s.state],
    s.online ? pct(s.cpu_pct) : "-",
    s.online ? pct(s.mem_pct) : "-",
    pct(s.disk_used_pct),
    s.first_seen_at ? ts(s.updated_at) : "-",
  ];
}

/** RFC 4180: 쉼표·따옴표·줄바꿈이 있으면 따옴표로 감싸고 따옴표는 두 번 */
export function csvEscape(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function buildServersCsv(servers: Server[]): string {
  const lines = [CSV_HEADER, ...servers.map(serverCsvRow)].map((r) => r.map(csvEscape).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export function downloadCsv(text: string, filename: string): void {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
