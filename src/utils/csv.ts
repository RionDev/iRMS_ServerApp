/**
 * 서버 목록 CSV 내보내기 — 운영팀 sample.csv 양식 그대로.
 *   열 8개: IP, OS, Place, 사용 Port, 접속하는 IP, 외부 접속 IP, 관리자, Desc
 *   포트는 숫자만 "21, 22, 53", IP 목록은 한 칸 안에서 줄바꿈, 빈 값은 "-", Desc 는 용도(여러 개면 줄바꿈)
 *   첫 줄은 sample 처럼 빈 줄, 그다음 머리글. UTF-8 BOM — 한글 Windows Excel 에서 바로 열린다
 */
import type { Server } from "../types/server";
import { parseIpList } from "./iplist";
import { parsePorts } from "./ports";

export const CSV_HEADER = ["IP", "OS", "Place", "사용 Port", "접속하는 IP", "외부 접속 IP", "관리자", "Desc"];

const dash = (v: string | null | undefined) => (v && v.trim() ? v.trim() : "-");
const ipCell = (raw: string | null) => { const e = parseIpList(raw); return e.length ? e.map((x) => x.ip).join("\n") : "-"; };
const portCell = (raw: string | null) => {
  const nums = parsePorts(raw).flatMap((p) => p.port.split("+")).map((p) => p.trim()).filter(Boolean);
  return nums.length ? [...new Set(nums)].join(", ") : "-";
};
const descCell = (purpose: string | null) => (purpose && purpose.trim() ? purpose.split(",").map((t) => t.trim()).filter(Boolean).join("\n") : "-");

export function serverCsvRow(s: Server): string[] {
  return [s.ip, dash(s.os), dash(s.location), portCell(s.ports), ipCell(s.allowed_ips), ipCell(s.outbound_ips), dash(s.manager), descCell(s.purpose)];
}

/** RFC 4180: 쉼표·따옴표·줄바꿈이 있으면 따옴표로 감싸고 따옴표는 두 번 */
export function csvEscape(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function buildServersCsv(servers: Server[]): string {
  const lines = [CSV_HEADER.map(() => ""), CSV_HEADER, ...servers.map(serverCsvRow)].map((r) => r.map(csvEscape).join(","));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export function downloadCsv(text: string, filename: string): void {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
