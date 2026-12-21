import { Button } from "@common/components/Button";
import { Input } from "@common/components/Input";
import { ConfirmModal } from "@common/components/ConfirmModal";
import { Modal } from "@common/components/Modal";
import { useFeatures } from "@common/hooks/useFeatures";
import { SERVER_APP, ServerFeature } from "../features";
import { ComboInput, type ComboOption } from "./ComboInput";
import { useThemeStore } from "@common/stores/themeStore";
import { useEffect, useState } from "react";
import { formatPorts, normalizePort, parsePorts, portForPurpose, purposeForPort, type PortEntry } from "../utils/ports";
import { serverTitle } from "../utils/format";
import { formatIpList, parseIpList, type IpEntry } from "../utils/iplist";
import type { ServerAccountInput, ServerHistory, ServerInstallInput } from "../types/server";
import { addServerHistory, deleteServer, deleteServerHistory, getAllServers, getServerHistory, updateServerHistory } from "../services/serverService";
import type { Server, ServerWriteRequest } from "../types/server";

interface ServerFormProps {
  isOpen: boolean;
  onClose: () => void;
  /** 있으면 수정, 없으면 등록 */
  server?: Server | null;
  /** 저장 결과(등록이면 새 서버)를 돌려주면 장비 이력 추가에 쓴다 */
  onSubmit: (data: ServerWriteRequest) => Promise<Server | void>;
  /** 수정 창의 "이 서버 삭제" 로 지운 뒤 */
  onDeleted?: () => void;
}

/**
 * 목업 "서버 등록" 모달. 에이전트가 먼저 보고한 서버는 자동 등록되므로
 * 등록은 에이전트를 설치할 수 없는 장비(NAS 등)용이고, 수정은 자동 등록된 서버의 담당자·용도 보완용이다.
 */
/** 접속 방식 → 기본 포트. 포트 칸이 비었거나 이전 방식의 기본 포트 그대로일 때만 바꾼다 (직접 적은 포트는 유지) */
const DEFAULT_PORT: Record<string, string> = { ssh: "22", ftp: "21", telnet: "23", http: "80", https: "443", rdp: "3389", vnc: "5900" };
/** 설치 경로 여러 개는 한 칸에 ";" 로 이어 붙여 저장 — 폼에서는 칸을 나눠 보여 준다 */
const splitPaths = (p?: string | null): string[] => { const a = (p ?? "").split(";").map((x) => x.trim()); return a.length ? a : [""]; };
const joinPaths = (a: string[]) => a.join(";");

const ACCESS_METHODS = ["SSH", "RDP", "VNC", "HTTP", "HTTPS", "Telnet", "FTP", "VMware", "VirtualBox"];   // VMware·VirtualBox = 가상 머신 콘솔 (포트 없음)
const ACCESS_OPTIONS: ComboOption[] = ACCESS_METHODS.map((m) => ({ value: m, hint: DEFAULT_PORT[m.toLowerCase()] }));
const defaultPort = (access: string) => DEFAULT_PORT[access.trim().toLowerCase()] ?? "";
const SERVER_ROOM = "Server Room";

export function ServerForm({ isOpen, onClose, server, onSubmit, onDeleted }: ServerFormProps) {
  const { can } = useFeatures(SERVER_APP);
  const [deleting, setDeleting] = useState(false);
  const { theme } = useThemeStore();
  const [ip, setIp] = useState("");
  const [purposes, setPurposes] = useState<string[]>([]);   // 용도 여러 개 — 저장은 "A, B" 로 합침
  const [manager, setManager] = useState("");
  const [ports, setPorts] = useState<PortEntry[]>([]);
  const [allowedIps, setAllowedIps] = useState<IpEntry[]>([]);
  const [outboundIps, setOutboundIps] = useState<IpEntry[]>([]);
  const [name, setName] = useState("");
  const [teams, setTeams] = useState<string>("");   // "" 없음, "1" Engine, "2" Analyst
  const [os, setOs] = useState("");
  const [osOptions, setOsOptions] = useState<ComboOption[]>([]);
  const [allowedOpts, setAllowedOpts] = useState<{ ip: ComboOption[]; note: ComboOption[] }>({ ip: [], note: [] });
  const [outboundOpts, setOutboundOpts] = useState<{ ip: ComboOption[]; note: ComboOption[] }>({ ip: [], note: [] });
  const [location, setLocation] = useState("");
  const [accounts, setAccounts] = useState<ServerAccountInput[]>([]);
  const [installs, setInstalls] = useState<ServerInstallInput[]>([]);
  const [compilers, setCompilers] = useState<ServerInstallInput[]>([]);   // kind=compiler — 용도가 Build·Develop 일 때만 보임
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("2");
  const [saving, setSaving] = useState(false);
  /** 장비 이력 줄 — idx 있으면 기존, 없으면 새로 적은 줄. 저장 때 추가·삭제 API 를 각각 부른다 */
  /** 설치 위치 선택지 — "Server Room" + 등록된 서버들이 이미 쓰는 위치 값 (새 값을 저장하면 다음부터 선택지에 뜬다).
   *  값이 서버 IP 면(그 서버 위의 VM) 그 서버 이름을 설명으로 붙인다 */
  const [locationOptions, setLocationOptions] = useState<ComboOption[]>([]);
  const [purposeOptions, setPurposeOptions] = useState<ComboOption[]>([]);
  const [managerOptions, setManagerOptions] = useState<ComboOption[]>([]);
  const [history, setHistory] = useState<{ idx?: number; happened_at: string; content: string; orig?: { happened_at: string; content: string } }[]>([]);
  const [removedHistory, setRemovedHistory] = useState<number[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setIp(server?.ip ?? "");
    setPurposes(server?.purpose ? server.purpose.split(",").map((t) => t.trim()).filter(Boolean) : []);
    setManager(server?.manager ?? "");
    setPorts(server?.ports ? parsePorts(server.ports) : []);
    setAllowedIps(parseIpList(server?.allowed_ips));
    setOutboundIps(parseIpList(server?.outbound_ips));
    setName(server?.name ?? "");
    setTeams(server?.teams != null ? String(server.teams) : "");
    setOs(server?.os ?? "");
    setLocation(server?.location ?? "");
    setInstalls((server?.installs ?? []).filter((x) => x.kind !== "compiler").map((x) => ({ name: x.name, path: x.path ?? "", description: x.description ?? "" })));
    setCompilers((server?.installs ?? []).filter((x) => x.kind === "compiler").map((x) => ({ kind: "compiler", name: x.name, path: x.path ?? "", description: x.description ?? "" })));
    setAccounts((server?.accounts ?? []).map((a) => ({ access: a.access, port: a.port ?? "", account: a.account ?? "", password: "", has_password: a.has_password })));
    setDescription(server?.description ?? "");
    setStatus(String(server?.status ?? 2));
    setHistory([]); setRemovedHistory([]);
    getAllServers()
      .then((all) => {
        const byIp = new Map(all.map((x) => [x.ip, x]));
        const values = [...new Set(all.map((x) => (x.location ?? "").trim()).filter((v) => v && v !== SERVER_ROOM))]
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        setLocationOptions(values.map((v) => { const h = byIp.get(v); return { value: v, hint: h ? (serverTitle(h) !== h.ip ? serverTitle(h) : undefined) : undefined }; }));
        // 용도·담당자도 다른 서버에 적힌 값을 선택지로 (새 값은 저장 뒤 다음부터 선택지에)
        const distinct = (pick: (x: Server) => string | null | undefined) => [...new Set(all.map((x) => (pick(x) ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v }));
        setPurposeOptions([...new Set(all.flatMap((x) => (x.purpose ?? "").split(",").map((t) => t.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v })));
        setManagerOptions(distinct((x) => x.manager));
        setOsOptions(distinct((x) => x.os));
        // 접근 허용 IP · 허용된 외부 IP 도 다른 서버에 적힌 값을 선택지로 (주소 옆에 설명 힌트, 설명도 따로)
        const ipOpts = (pick: (x: Server) => string | null) => {
          const entries = all.flatMap((x) => parseIpList(pick(x)));
          const byIp = new Map<string, string>(); const notes = new Set<string>();
          const nameOf = new Map(all.map((x) => [x.ip, serverTitle(x)]));   // 등록된 서버 IP 는 설명 = 그 서버 이름
          for (const e of entries) { if (!e.ip) continue; const n = nameOf.get(e.ip) ?? e.note; if (!byIp.has(e.ip) || nameOf.has(e.ip)) byIp.set(e.ip, n); if (n) notes.add(n); }
          return { ip: [...byIp.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([v, h]) => ({ value: v, hint: h || undefined })), note: [...notes].sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v })) };
        };
        setAllowedOpts(ipOpts((x) => x.allowed_ips)); setOutboundOpts(ipOpts((x) => x.outbound_ips));
      })
      .catch(() => { setLocationOptions([]); setPurposeOptions([]); setManagerOptions([]); });
    if (server) getServerHistory(server.idx, 100).then((p) => setHistory(p.items.map((h: ServerHistory) => ({ idx: h.idx, happened_at: h.happened_at, content: h.content, orig: { happened_at: h.happened_at, content: h.content } })))).catch(() => {});
  }, [isOpen, server]);

  // 접속 계정에 방식·포트가 채워지면 사용 포트에도 같은 줄을 넣는다 (같은 포트가 이미 있으면 안 넣고, 지우지는 않는다).
  // 글자 칠 때마다가 아니라 칸을 떠날 때·저장할 때만 — 안 그러면 3389 를 치는 동안 3, 33, 338 이 들어간다
  const syncPortsFromAccounts = (accs: ServerAccountInput[], cur: PortEntry[]): PortEntry[] => {
    const missing = accs
      .filter((a) => a.access.trim() && (a.port ?? "").trim())
      .map((a) => ({ purpose: a.access.trim(), port: normalizePort(a.port ?? "") }))
      .filter((e, i, arr) => arr.findIndex((x) => x.port === e.port) === i)
      .filter((e) => !cur.some((p) => normalizePort(p.port) === e.port));
    return missing.length ? [...cur, ...missing] : cur;
  };
  const syncPorts = () => setPorts((prev) => syncPortsFromAccounts(accounts, prev));


  // 비운 칸: 원래 값이 있었으면 "" 로 보내 지운다 (undefined 는 BE 가 '안 바꿈' 으로 처리해 안 지워졌음)
  const clr = (v: string, orig: string | null | undefined) => v || (orig ? "" : undefined);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const data: ServerWriteRequest = {
      purpose: clr(purposes.map((t) => t.trim()).filter(Boolean).join(", "), server?.purpose),
      manager: clr(manager.trim(), server?.manager),
      ports: clr(formatPorts(syncPortsFromAccounts(accounts, ports)), server?.ports),
      allowed_ips: clr(formatIpList(allowedIps), server?.allowed_ips),
      outbound_ips: clr(formatIpList(outboundIps), server?.outbound_ips),
      installs: [
        ...installs.filter((x) => x.name.trim()).map((x) => ({ kind: "install" as const, name: x.name.trim(), path: joinPaths(splitPaths(x.path).map((q) => q.trim()).filter(Boolean)) || undefined, description: x.description?.trim() || undefined })),
        ...compilers.filter((x) => x.name.trim()).map((x) => ({ kind: "compiler" as const, name: x.name.trim(), description: x.description?.trim() || undefined })),
      ],
      accounts: accounts.filter((a) => a.access.trim()).map((a) => ({ access: a.access.trim(), port: a.port?.trim() || undefined, account: a.account?.trim() || undefined, password: a.password || undefined })),
      name: clr(name.trim(), server?.name),
      teams: teams ? Number(teams) : (server?.teams != null ? null : undefined),
      ...(!server || !server.first_seen_at ? { os: os.trim() } : {}),
      location: clr(location.trim(), server?.location),
      description: clr(description.trim(), server?.description),
      status: server?.status === 1 ? 2 : Number(status),   // 승인 대기 서버는 저장 = 승인
    };
    if (server?.status === 1 && !teams) { alert("승인하려면 관리 팀을 골라 주세요."); return; }
    if (!server) data.ip = ip.trim();
    setSaving(true);
    try {
      const target = await onSubmit(data);
      // 장비 이력: 지운 기존 줄 삭제, 새로 적은 줄 추가 (서버 idx 가 필요하므로 저장 뒤)
      const idx = server?.idx ?? target?.idx;
      if (idx != null) {
        for (const hid of removedHistory) await deleteServerHistory(idx, hid).catch(() => {});
        for (const h of history) {
          if (h.idx == null) { if (h.content.trim() && h.happened_at) await addServerHistory(idx, h.happened_at, h.content.trim()).catch(() => {}); }
          else if (h.orig && (h.orig.happened_at !== h.happened_at || h.orig.content !== h.content.trim()) && h.content.trim() && h.happened_at) await updateServerHistory(idx, h.idx, h.happened_at, h.content.trim()).catch(() => {});
        }
      }
    } finally { setSaving(false); }
  };

  const selectStyle: React.CSSProperties = {
    width: "100%", padding: "8px", borderRadius: theme.radius.sm, border: `1px solid ${theme.colors.border}`,
    fontFamily: theme.fontFamily, fontSize: theme.fontSize.base, color: theme.colors.text, backgroundColor: theme.colors.surface, boxSizing: "border-box",
  };
  const labelStyle: React.CSSProperties = { display: "block", fontSize: theme.fontSize.sm, color: theme.colors.textMuted, marginBottom: "4px" };
  const hintStyle: React.CSSProperties = { fontWeight: 400, color: theme.colors.textMuted, marginLeft: "4px" };
  const sectionStyle: React.CSSProperties = { fontSize: theme.fontSize.sm, fontWeight: 600, color: theme.colors.textSecondary, paddingTop: "8px", borderTop: `1px solid ${theme.colors.border}` };
  const monoStyle: React.CSSProperties = { fontFamily: "ui-monospace, Menlo, Consolas, monospace" };
  const xBtn: React.CSSProperties = { border: "none", background: "none", color: theme.colors.textMuted, cursor: "pointer", fontSize: theme.fontSize.base };
  const addBtn: React.CSSProperties = { alignSelf: "flex-start", border: `1px dashed ${theme.colors.border}`, background: "none", color: theme.colors.textMuted, borderRadius: theme.radius.sm, padding: "4px 10px", cursor: "pointer", fontFamily: theme.fontFamily, fontSize: theme.fontSize.sm };
  /** "IP | 설명" 줄 편집기 (접근 허용 IP · 허용된 외부 IP 공용) */
  const ipRows = (label: string, rows: IpEntry[], setRows: (r: IpEntry[]) => void, phIp: string, phNote: string, opts: { ip: ComboOption[]; note: ComboOption[] } = { ip: [], note: [] }) => (
    <div>
      <label style={labelStyle}>{label}</label>
      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        {rows.map((r, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 12px 1fr 20px", gap: "6px", alignItems: "center" }}>
            <ComboInput value={r.ip} options={opts.ip} onChange={(v) => { const hit = opts.ip.find((o) => o.value === v); setRows(rows.map((x, k) => (k === i ? { ...x, ip: v, note: x.note || (hit?.hint ?? "") } : x))); }} placeholder={phIp} style={{ ...selectStyle, ...monoStyle }} />
            <span style={{ color: theme.colors.textMuted, textAlign: "center" }}>|</span>
            <ComboInput value={r.note} options={opts.note} onChange={(v) => setRows(rows.map((x, k) => (k === i ? { ...x, note: v } : x)))} placeholder={phNote} style={selectStyle} />
            <button type="button" onClick={() => setRows(rows.filter((_, k) => k !== i))} title="삭제" style={xBtn}>✕</button>
          </div>
        ))}
        <button type="button" onClick={() => setRows([...rows, { ip: "", note: "" }])} style={addBtn}>+ IP 추가</button>
      </div>
    </div>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={server?.status === 1 ? "서버 승인" : server ? "서버 정보 수정" : "서버 등록"} maxWidth={720} staticBackdrop>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: "14px", width: "min(672px, calc(90vw - 48px))" }}>
        {!server && (
          <div style={{ padding: "10px 12px", borderRadius: theme.radius.md, background: theme.colors.primarySoft, color: theme.colors.primarySoftText, fontSize: theme.fontSize.sm }}>
            에이전트를 설치하면 첫 보고에서 자동으로 등록됩니다. 직접 등록은 에이전트를 설치할 수 없는 장비(NAS · 스위치 등)에만 쓰세요.
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px 16px", alignItems: "start" }}>
        {server ? (
          <Input label="IP (변경 불가)" value={server.ip} readOnly disabled />
        ) : (
          <Input label="IP" value={ip} onChange={(e) => setIp(e.target.value)} placeholder="192.168.100.x" required />
        )}
        {server?.first_seen_at && (
          <div>
            <label style={labelStyle}>OS <span style={hintStyle}>에이전트 보고 값</span></label>
            <div style={{ minHeight: "36px", display: "flex", alignItems: "center", color: theme.colors.textSecondary, fontSize: theme.fontSize.base }}>{server.os ?? "-"}</div>
          </div>
        )}
        {(!server || !server.first_seen_at) && (
          <div>
            <label style={labelStyle}>OS <span style={{ fontWeight: 400, color: theme.colors.textMuted }}>(에이전트가 보고하면 그 값으로 바뀜)</span></label>
            <ComboInput value={os} onChange={setOs} options={osOptions} placeholder="예: Ubuntu 24.04, Windows Server 2019, ESXi 8" style={selectStyle} />
          </div>
        )}
        <Input label="이름" value={name} onChange={(e) => setName(e.target.value)} placeholder={server?.hostname && !/^localhost/i.test(server.hostname) ? server.hostname : "예: ESXi 호스트 1, 빌드 서버"} />
        <div>
          <label style={labelStyle}>관리 팀</label>
          <select style={selectStyle} value={teams} onChange={(e) => setTeams(e.target.value)}>
            <option value="">(없음)</option>
            <option value="1">Engine</option>
            <option value="2">Analyst</option>
          </select>
        </div>
        <div>
          <label style={labelStyle}>담당자</label>
          <ComboInput value={manager} onChange={setManager} options={managerOptions} placeholder="이름" style={selectStyle} />
        </div>
        <div>
          <label style={labelStyle}>설치 위치 <span style={hintStyle}>호스트 IP 면 그 위의 VM</span></label>
          <ComboInput value={location} onChange={setLocation} options={[{ value: SERVER_ROOM }, ...locationOptions]} placeholder="Server Room 또는 호스트 IP" style={selectStyle} />
        </div>
        </div>
        <div>
          <label style={labelStyle}>용도 <span style={hintStyle}>여러 개면 줄을 더합니다</span></label>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {(purposes.length === 0 ? [""] : purposes).map((v, i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 20px", gap: "6px", alignItems: "center" }}>
                <ComboInput value={v} onChange={(nv) => setPurposes((prev) => { const arr = prev.length === 0 ? [""] : [...prev]; arr[i] = nv; return arr; })} options={purposeOptions.filter((o) => !purposes.includes(o.value) || o.value === v)} placeholder="예: 빌드 서버" style={selectStyle} />
                <button type="button" onClick={() => setPurposes((prev) => prev.filter((_, k) => k !== i))} title="삭제" style={xBtn}>✕</button>
              </div>
            ))}
            <button type="button" onClick={() => setPurposes((prev) => [...(prev.length === 0 ? [""] : prev), ""])} style={addBtn}>+ 용도 추가</button>
          </div>
        </div>
        <div style={sectionStyle}>접속</div>
        <div>
          <label style={labelStyle}>접속 계정 — 방법 | 포트 | 계정 | 비밀번호 (한 서버에 여러 줄){server ? ". 비밀번호는 바꿀 때만 입력" : ""}</label>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {accounts.map((a, i) => {
              const set = (patch: Partial<ServerAccountInput>) => setAccounts(accounts.map((x, k) => (k === i ? { ...x, ...patch } : x)));
              return (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "110px 80px 1fr 1fr 20px", gap: "6px", alignItems: "center" }}>
                  <div onBlur={syncPorts} style={{ display: "contents" }}>
                  <ComboInput value={a.access} options={ACCESS_OPTIONS} onChange={(access) => { const cur = a.port?.trim() ?? ""; set(!cur || cur === defaultPort(a.access) ? { access, port: defaultPort(access) } : { access }); }} placeholder="SSH, RDP …" style={selectStyle} />
                  <input value={a.port ?? ""} onChange={(e) => set({ port: e.target.value })} placeholder="포트" inputMode="numeric" style={{ ...selectStyle, ...monoStyle }} />
                  </div>
                  <input value={a.account ?? ""} onChange={(e) => set({ account: e.target.value })} placeholder="계정" autoComplete="off" style={{ ...selectStyle, ...monoStyle }} />
                  <input value={a.password ?? ""} type="password" onChange={(e) => set({ password: e.target.value })} placeholder={a.has_password ? "●●●●●●●●" : "비밀번호"} title={a.has_password ? "저장된 비밀번호 있음 — 비워 두면 유지, 새로 치면 교체" : undefined} autoComplete="new-password" style={{ ...selectStyle, ...monoStyle, ...(a.has_password && !a.password ? { borderColor: theme.colors.primary } : {}) }} />
                  <button type="button" onClick={() => setAccounts(accounts.filter((_, k) => k !== i))} title="삭제" style={xBtn}>✕</button>
                </div>
              );
            })}
            <button type="button" onClick={() => setAccounts([...accounts, { access: "", port: "", account: "", password: "" }])} style={addBtn}>+ 계정 추가</button>
          </div>
        </div>
        <div>
          <label style={labelStyle}>사용 포트 (용도 | 포트)</label>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {ports.map((p, i) => (
              <div key={i} style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                <input value={p.purpose} onChange={(e) => { const purpose = e.target.value; const cur = p.port.trim(); const wasAuto = !cur || cur === portForPurpose(p.purpose); const auto = wasAuto ? portForPurpose(purpose) : undefined; setPorts(ports.map((x, k) => (k === i ? { ...x, purpose, port: auto ?? (wasAuto && !portForPurpose(purpose) && cur === portForPurpose(p.purpose) ? "" : x.port) } : x))); }} placeholder="용도 (HTTP, SSH, SVN …)" style={{ ...selectStyle, flex: 2 }} />
                <span style={{ color: theme.colors.textMuted }}>|</span>
                <input value={p.port} onChange={(e) => { const port = e.target.value; const cur = p.purpose.trim(); const wasAuto = !cur || cur === purposeForPort(p.port); const auto = wasAuto ? purposeForPort(port) : undefined; setPorts(ports.map((x, k) => (k === i ? { ...x, port, purpose: auto ?? (wasAuto && !purposeForPort(port) && cur === purposeForPort(p.port) ? "" : x.purpose) } : x))); }} placeholder="포트 (여러 개면 20 21)" style={{ ...selectStyle, flex: 1, fontFamily: "ui-monospace, Menlo, monospace" }} />
                <button type="button" onClick={() => setPorts(ports.filter((_, k) => k !== i))} title="삭제" style={{ border: "none", background: "none", color: theme.colors.textMuted, cursor: "pointer", fontSize: theme.fontSize.base }}>✕</button>
              </div>
            ))}
            <button type="button" onClick={() => setPorts([...ports, { purpose: "", port: "" }])} style={{ alignSelf: "flex-start", border: `1px dashed ${theme.colors.border}`, background: "none", color: theme.colors.textMuted, borderRadius: theme.radius.sm, padding: "4px 10px", cursor: "pointer", fontFamily: theme.fontFamily, fontSize: theme.fontSize.sm }}>+ 포트 추가</button>
          </div>
        </div>
        {ipRows("접근 허용 IP (이 서버로 들어올 수 있는 IP) — IP | 설명", allowedIps, setAllowedIps, "192.168.100.0/24", "사내망", allowedOpts)}
        {ipRows("허용된 외부 IP (이 서버가 나가는 외부 IP) — IP | 설명", outboundIps, setOutboundIps, "1.2.3.4", "업데이트 서버", outboundOpts)}
        <div style={sectionStyle}>기록 · 설치</div>
        <div>
          <label style={labelStyle}>장비 이력 — 날짜 | 내용 (작성자는 저장 시 로그인 이름)</label>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {history.map((h, i) => (
              <div key={h.idx ?? `n${i}`} style={{ display: "grid", gridTemplateColumns: "140px 1fr 20px", gap: "6px", alignItems: "center" }}>
                <input type="date" value={h.happened_at} onChange={(e) => setHistory(history.map((x, k) => (k === i ? { ...x, happened_at: e.target.value } : x)))} style={{ ...selectStyle, ...monoStyle }} />
                <input value={h.content} onChange={(e) => setHistory(history.map((x, k) => (k === i ? { ...x, content: e.target.value } : x)))} placeholder="예: HDD 2번 교체 (WD 4TB)" maxLength={2000} style={selectStyle} />
                <button type="button" onClick={() => { if (h.idx != null) setRemovedHistory([...removedHistory, h.idx]); setHistory(history.filter((_, k) => k !== i)); }} title="삭제" style={xBtn}>✕</button>
              </div>
            ))}
            <button type="button" onClick={() => setHistory([...history, { happened_at: new Date().toISOString().slice(0, 10), content: "" }])} style={addBtn}>+ 이력 추가</button>
          </div>
        </div>
        <div>
          <label style={labelStyle}>설치 항목 — 이름 | 경로 | 설명 (메모의 "설치된 ~" 대신)</label>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {installs.map((x, i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr 1.4fr 20px", gap: "6px", alignItems: "start" }}>
                <input value={x.name} onChange={(e) => setInstalls(installs.map((y, k) => (k === i ? { ...y, name: e.target.value } : y)))} placeholder="이름 (NpCSB, MySQL …)" maxLength={100} style={selectStyle} />
                {/* 경로는 한 이름에 여러 개 — 입력칸을 줄로 늘리고 저장은 ";" 로 이어 붙임 */}
                <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  {splitPaths(x.path).map((pth, j, arr) => (
                    <div key={j} style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                      <input value={pth} onChange={(e) => setInstalls(installs.map((y, k) => (k === i ? { ...y, path: joinPaths(arr.map((q, m) => (m === j ? e.target.value : q))) } : y)))} placeholder={j === 0 ? "경로 (/opt/irms, C:\\INCA\\argus)" : "경로"} maxLength={255} style={{ ...selectStyle, ...monoStyle, flex: 1 }} />
                      {arr.length > 1 && <button type="button" onClick={() => setInstalls(installs.map((y, k) => (k === i ? { ...y, path: joinPaths(arr.filter((_, m) => m !== j)) } : y)))} title="경로 삭제" style={xBtn}>−</button>}
                      {j === arr.length - 1 && <button type="button" onClick={() => setInstalls(installs.map((y, k) => (k === i ? { ...y, path: joinPaths([...arr, ""]) } : y)))} title="경로 추가" style={xBtn}>+</button>}
                    </div>
                  ))}
                </div>
                <input value={x.description ?? ""} onChange={(e) => setInstalls(installs.map((y, k) => (k === i ? { ...y, description: e.target.value } : y)))} placeholder="설명 (버전·용도)" maxLength={255} style={selectStyle} />
                <button type="button" onClick={() => setInstalls(installs.filter((_, k) => k !== i))} title="삭제" style={xBtn}>✕</button>
              </div>
            ))}
            <button type="button" onClick={() => setInstalls([...installs, { name: "", path: "", description: "" }])} style={addBtn}>+ 설치 항목 추가</button>
          </div>
        </div>
        {(/build|develop|개발|빌드/i.test(purposes.join(",")) || compilers.length > 0) && (
          <div>
            <label style={labelStyle}>컴파일러 — 이름 | 버전 (Build·Develop 서버)</label>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {compilers.map((x, i) => (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 20px", gap: "6px", alignItems: "center" }}>
                  <input value={x.name} onChange={(e) => setCompilers(compilers.map((y, k) => (k === i ? { ...y, name: e.target.value } : y)))} placeholder="이름 (gcc, MSVC, clang …)" maxLength={100} style={selectStyle} />
                  <input value={x.description ?? ""} onChange={(e) => setCompilers(compilers.map((y, k) => (k === i ? { ...y, description: e.target.value } : y)))} placeholder="버전 (4.8.5, 2010 …)" maxLength={255} style={{ ...selectStyle, ...monoStyle }} />
                  <button type="button" onClick={() => setCompilers(compilers.filter((_, k) => k !== i))} title="삭제" style={xBtn}>✕</button>
                </div>
              ))}
              <button type="button" onClick={() => setCompilers([...compilers, { kind: "compiler", name: "", description: "" }])} style={addBtn}>+ 컴파일러 추가</button>
            </div>
          </div>
        )}
        <div>
          <label style={labelStyle}>메모</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="엑셀의 etc 란. 자유 메모" style={{ ...selectStyle, resize: "vertical" }} />
        </div>
        {server?.status === 1 ? (
          <div style={{ padding: "10px 12px", borderRadius: theme.radius.sm, backgroundColor: theme.colors.surfaceMuted, fontSize: theme.fontSize.sm, color: theme.colors.text }}>
            <b style={{ color: theme.colors.warning }}>승인 대기</b> — 관리 팀을 고르고 저장하면 승인됩니다.{!teams && <span style={{ color: theme.colors.danger }}> 관리 팀을 골라 주세요.</span>}
          </div>
        ) : (!server || !server.first_seen_at) ? (
          <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: theme.fontSize.base, color: theme.colors.text, cursor: "pointer" }}>
            <input type="checkbox" checked={status === "3"} onChange={(e) => setStatus(e.target.checked ? "3" : "2")} />
            오프라인 <span style={{ color: theme.colors.textMuted, fontSize: theme.fontSize.sm }}>— 일부러 꺼 둔 장비. 체크하면 "미수신" 대신 "오프라인" 으로 표시</span>
          </label>
        ) : (
          <div>
            <label style={labelStyle}>상태</label>
            <select style={selectStyle} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="2">활성</option>
              <option value="3">비활성</option>
            </select>
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: "8px", marginTop: "4px" }}>
          {server && can(ServerFeature.MANAGE) && (
            <button
              type="button"
              onClick={() => setDeleting(true)}
              style={{ marginRight: "auto", border: "none", background: "none", padding: 0, color: theme.colors.dangerSoftText, fontFamily: theme.fontFamily, fontSize: theme.fontSize.sm, cursor: "pointer" }}
            >
              이 서버 삭제
            </button>
          )}
          <Button type="button" variant="secondary" onClick={onClose}>취소</Button>
          <Button type="submit" disabled={saving}>{server?.status === 1 ? "승인" : server ? "저장" : "등록"}</Button>
        </div>
      </form>
      {server && (
        <ConfirmModal
          isOpen={deleting}
          title="서버 삭제"
          confirmLabel="삭제"
          busyLabel="지우는 중…"
          danger
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await deleteServer(server.idx);
            onDeleted?.();
          }}
        >
          <b style={{ color: theme.colors.text }}>{serverTitle(server)}</b> (<span style={{ fontFamily: "ui-monospace, Menlo, monospace" }}>{server.ip}</span>) 를 지웁니다. 지표 이력 · 디스크 · 이벤트가 함께 지워지고 되돌릴 수 없습니다.
        </ConfirmModal>
      )}
    </Modal>
  );
}
