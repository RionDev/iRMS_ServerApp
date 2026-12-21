import { Button } from "@common/components/Button";
import { Chip } from "@common/components/StatusBadge";
import { Modal } from "@common/components/Modal";
import { Input } from "@common/components/Input";
import { useFeatures } from "@common/hooks/useFeatures";
import { useThemeStore } from "@common/stores/themeStore";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { SERVER_APP, ServerFeature } from "../features";
import {
  getServerCredentials,
  getServerEvents,
  getServerHistory,
  getServerHardware,
  getServerMetrics,
} from "../services/serverService";
import type { MetricPoint, Server, ServerCredential, ServerEvent, ServerHardware, ServerHistory } from "../types/server";
import { driftLabel, formatDateTime, sizeLabel, stateReasons, timeAgo, uptimeLabel, serverTitle, teamLabel } from "../utils/format";
import { InstallGuideModal } from "./InstallGuide";
import { displayPort, parsePorts } from "../utils/ports";
import { parseIpList } from "../utils/iplist";
import { Meter } from "./Meter";
import { Sparkline } from "./Sparkline";
import { StateBadge } from "./StateBadge";
import { HoverCard } from "./HoverCard";
import { StorageTable } from "./StorageTable";

interface ServerDetailProps {
  server: Server;
  onClose: () => void;
  onEdit: (s: Server) => void;
  /** 접속 정보 모달이 열려 있는 동안 true — 목록 자동 새로고침을 멈추기 위해 */
  onModalChange?: (open: boolean) => void;
  /** 바뀌면 이력·지표·저장소를 다시 읽는다 (저장 직후·자동 새로고침) */
  reloadKey?: number;
}

type Tab = "overview" | "services" | "storage" | "log";

/**
 * 서버 상세 서랍(720) — 머리(이름 · 상태 배지 · 승인 대기 · ×, 아래 IP · OS · 수신 시각) → 경고 사유 상자
 *   → 탭 [개요 · 감시 서비스/VM · 저장소 · 기록] → 아래 고정 단추 줄(승인 · 접속 정보 · 정보 수정).
 * 머리 · 탭 · 단추 줄은 그대로 두고 탭 내용만 스크롤한다. 삭제는 [정보 수정] 창 안에 있다.
 */
export function ServerDetail({ server: s, onClose, onEdit, onModalChange, reloadKey }: ServerDetailProps) {
  const { theme } = useThemeStore();
  const { can } = useFeatures(SERVER_APP);
  const [metrics, setMetrics] = useState<MetricPoint[]>([]);
  const [hw, setHw] = useState<ServerHardware | null>(null);
  const [events, setEvents] = useState<ServerEvent[]>([]);
  const [history, setHistory] = useState<ServerHistory[]>([]);
  const [credOpen, setCredOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  useEffect(() => { onModalChange?.(credOpen || installOpen); return () => onModalChange?.(false); }, [credOpen, installOpen, onModalChange]);
  const [myPw, setMyPw] = useState("");
  const [cred, setCred] = useState<ServerCredential[] | null>(null);
  const [credBusy, setCredBusy] = useState(false);
  const [credError, setCredError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("overview");

  const prevIdx = useRef<number | null>(null);
  useEffect(() => {
    let mounted = true;
    if (prevIdx.current !== s.idx) { setMetrics([]); setHw(null); setEvents([]); setCred(null); setHistory([]); setTab("overview"); prevIdx.current = s.idx; }   // 다른 서버로 바뀔 때만 비운다 — 같은 서버 새로고침은 기존 값 유지 (깜빡임 없음)
    getServerHistory(s.idx, 20).then((p) => mounted && setHistory(p.items)).catch(() => {});
    getServerMetrics(s.idx, 30).then((p) => mounted && setMetrics(p)).catch(() => {});
    getServerHardware(s.idx).then((h) => mounted && setHw(h)).catch(() => {});
    getServerEvents(s.idx, 5).then((p) => mounted && setEvents(p.items)).catch(() => {});
    return () => { mounted = false; };
  }, [s.idx, s.updated_at, reloadKey]);

  const secTitle = (t: string, extra?: ReactNode) => (
    <p style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "20px 0 8px", fontSize: theme.fontSize.sm, fontWeight: 600, color: theme.colors.textSecondary }}>
      <span>{t}</span>{extra && <span style={{ fontWeight: 400, color: theme.colors.textMuted }}>{extra}</span>}
    </p>
  );
  const dl = (rows: [string, ReactNode][]) => (
    <dl style={{ display: "grid", gridTemplateColumns: "96px 1fr", rowGap: "8px", columnGap: "12px", margin: 0, fontSize: theme.fontSize.base }}>
      {rows.map(([k, v]) => (
        <div key={k} style={{ display: "contents" }}>
          <dt style={{ color: theme.colors.textMuted }}>{k}</dt>
          <dd style={{ margin: 0, color: theme.colors.text, overflowWrap: "anywhere" }}>{v ?? "-"}</dd>
        </div>
      ))}
    </dl>
  );
  const mono: React.CSSProperties = { fontFamily: "ui-monospace, Menlo, Consolas, monospace" };
  const ipTable = (raw: string) => (
    <table style={{ borderCollapse: "collapse", fontSize: theme.fontSize.sm }}><tbody>
      {parseIpList(raw).map((e, i) => (
        <tr key={i}><td style={{ padding: "1px 10px 1px 0", ...mono }}>{e.ip}</td><td style={{ padding: "1px 0", color: theme.colors.textMuted }}>{e.note}</td></tr>
      ))}
    </tbody></table>
  );
  const rowLine: React.CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${theme.colors.border}`, fontSize: theme.fontSize.base, gap: "8px" };


  const handleCred = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredBusy(true);
    setCredError(null);
    try { setCred(await getServerCredentials(s.idx, myPw)); setMyPw(""); }
    catch (e) {
      // 403 = 본인 비밀번호 틀림 (BE 가 401 대신 403 을 준다 — 401 은 공용 클라이언트가 토큰 만료로 처리)
      const detail = (e as { response?: { status?: number; data?: { detail?: string } } }).response;
      setCredError(detail?.status === 403 ? (detail.data?.detail ?? "비밀번호가 올바르지 않습니다.") : "조회에 실패했습니다. 잠시 뒤 다시 시도하세요.");
    } finally { setCredBusy(false); }
  };

  const spec = [s.cpu, s.memory].filter(Boolean).join(" · ") || null;
  const driftWarn = s.time_drift_sec != null && Math.abs(s.time_drift_sec) > 60;
  const closeCred = () => { setCredOpen(false); setCred(null); setMyPw(""); setCredError(null); };
  const c = theme.colors;

  // ESXi 는 목록 전부가 VM. 그 외(VirtualBox 호스트 등)는 desc 가 "… VM" 인 항목만 VM 으로 떼어 따로 보인다
  const isEsxi = !!s.os?.startsWith("VMware");
  const isVm = (v: { desc?: string | null }) => isEsxi || /\bvm$/i.test((v.desc ?? "").trim());
  const vms = s.service_list.filter(isVm);
  const svcs = s.service_list.filter((v) => !isVm(v));
  const svcTabLabel = isEsxi ? "VM" : "감시 서비스";
  const svcTabCount = isEsxi ? vms.length : svcs.length + vms.length;

  const bad = s.state === "warning" || s.state === "danger";
  const pending = s.status === 1;
  const canManage = can(ServerFeature.MANAGE);
  const canCred = can(ServerFeature.CREDENTIALS) && s.can_view_credentials;
  const subParts = [s.ip, s.os ? `${s.os}${s.arch ? ` (${s.arch})` : ""}` : null, s.first_seen_at ? `${timeAgo(s.updated_at)} 수신` : "보고 없음"].filter(Boolean) as string[];

  const svcRow = (v: { name: string; state: string; desc?: string | null }, showDesc: boolean) => (
    <div key={v.name} style={rowLine}>
      <span style={{ minWidth: 0 }}><span style={mono}>{v.name}</span>{showDesc && v.desc ? <span style={{ color: c.textMuted, marginLeft: "8px" }}>{v.desc}</span> : null}</span>
      <StateBadge state={s.online ? (v.state === "running" ? "ok" : v.state === "off" ? "offline" : "danger") : "unreported"} label={!s.online ? "알 수 없음" : v.state === "running" ? "실행 중" : v.state === "off" ? "꺼짐" : "중지"} />
    </div>
  );
  const empty = (t: string) => <p style={{ color: c.textMuted, fontSize: theme.fontSize.sm, margin: 0 }}>{t}</p>;
  const tableSm = (rows: ReactNode) => <table style={{ borderCollapse: "collapse", fontSize: theme.fontSize.sm }}><tbody>{rows}</tbody></table>;

  const resourceBox = (label: string, v: number | null, show: boolean) => (
    <div style={{ padding: "10px 12px", border: `1px solid ${c.border}`, borderRadius: theme.radius.md, minWidth: 0 }}>
      <div style={{ fontSize: theme.fontSize.sm, color: c.textMuted, marginBottom: "6px" }}>{label}</div>
      <Meter value={show ? v : null} width="100%" />
    </div>
  );

  const overview = (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "8px" }}>
        {resourceBox("CPU", s.cpu_pct, s.online)}
        {resourceBox("메모리", s.mem_pct, s.online)}
        {resourceBox("디스크", s.disk_used_pct, true)}
      </div>
      {secTitle("CPU 최근 30분", s.hw_generation > 1 ? "현재 장비만 · 교체 전 이력은 DB 보관" : undefined)}
      <Sparkline values={metrics.map((p) => p.cpu_pct)} height={40} />

      {secTitle("기본 정보", !s.purpose && !s.manager ? <span style={{ color: c.warningSoftText }}>용도 · 담당자가 비어 있습니다 — [정보 수정]에서 채우세요</span> : undefined)}
      {dl([
        ["관리 팀", s.teams != null ? teamLabel(s.teams) : null],
        ["담당자", s.manager],
        ["용도", s.purpose],
        ["설치 위치", s.location],
        ["메모", s.description ? <span style={{ whiteSpace: "pre-wrap" }}>{s.description}</span> : null],
      ])}

      {secTitle("장비")}
      {dl([
        ["OS", s.os ? `${s.os}${s.arch ? ` (${s.arch})` : ""}` : null],
        ["사양", spec],
        ["디스크", s.disk_total ? `${sizeLabel(s.disk_total)} 중 ${sizeLabel(s.disks)} 남음${s.disk_used_pct != null ? ` (${s.disk_used_pct}% 사용)` : ""}` : null],
        ["가동 시간", uptimeLabel(s.uptime_sec)],
        ["서버 시계", <span style={{ color: driftWarn ? c.warningSoftText : undefined }}>{driftLabel(s.time_drift_sec)}</span>],
        ["에이전트", s.agent_version ?? (s.first_seen_at ? "구버전" : "미설치")],
        ["장비 식별자", s.hw_generation > 1
          ? <span><span style={mono}>{s.machine_id ?? "-"}</span> <span style={{ color: c.warningSoftText }}>· {s.hw_generation}번째 장비 (교체 {formatDateTime(s.hw_changed_at)})</span></span>
          : (s.machine_id ? <span style={mono} title="에이전트가 읽은 하드웨어 시리얼. 같은 IP 에 다른 시리얼이 오면 장비 교체로 본다">{s.machine_id}</span> : null)],
        ["마지막 수신", s.first_seen_at ? `${timeAgo(s.updated_at)} (${formatDateTime(s.updated_at)})` : null],
      ])}

      {secTitle("접속 · 네트워크")}
      {dl([
        ["접속", s.account_count > 0 ? (
          <span style={{ display: "inline-flex", gap: "4px", alignItems: "center", flexWrap: "wrap" }}>
            {s.access_methods.map((m) => <Chip key={m}>{m}</Chip>)}
            <span style={{ color: c.textMuted, fontSize: theme.fontSize.sm }}>계정 {s.account_count}개{canCred ? " — [접속 정보]에서" : ""}</span>
          </span>
        ) : null],
        ["허용된 외부 IP", s.outbound_ips ? ipTable(s.outbound_ips) : null],
        ["사용 포트", s.ports ? tableSm(parsePorts(s.ports).map((p, i) => (
          <tr key={i}>
            <td style={{ padding: "1px 10px 1px 0", color: c.textMuted }}>{p.purpose || "-"}</td>
            <td style={{ padding: "1px 0", ...mono }}>{displayPort(p.port)}</td>
          </tr>
        ))) : null],
        ["접근 허용 IP", s.allowed_ips ? ipTable(s.allowed_ips) : null],
      ])}

      {((s.installs ?? []).length > 0) && (
        <>
          {secTitle("설치")}
          {dl([
            ["설치 항목", (s.installs ?? []).some((x) => x.kind !== "compiler") ? tableSm(s.installs.filter((x) => x.kind !== "compiler").map((x) => (
              <tr key={x.idx}>
                <td style={{ padding: "1px 10px 1px 0", fontWeight: 500, verticalAlign: "top" }}>{x.name}</td>
                <td style={{ padding: "1px 10px 1px 0", ...mono, color: c.textMuted }}>{(x.path ?? "").split(";").map((q) => q.trim()).filter(Boolean).map((q, j) => <div key={j}>{q}</div>)}</td>
                <td style={{ padding: "1px 0", color: c.textMuted, verticalAlign: "top" }}>{x.description ?? ""}</td>
              </tr>
            ))) : null],
            ["컴파일러", (s.installs ?? []).some((x) => x.kind === "compiler") ? tableSm(s.installs.filter((x) => x.kind === "compiler").map((x) => (
              <tr key={x.idx}>
                <td style={{ padding: "1px 10px 1px 0", fontWeight: 500 }}>{x.name}</td>
                <td style={{ padding: "1px 0", ...mono }}>{x.description ?? ""}</td>
              </tr>
            ))) : null],
          ])}
        </>
      )}
    </>
  );

  const services = (
    <>
      {!isEsxi && (
        <>
          {secTitle("감시 서비스", svcs.length > 0 ? `${svcs.length}개${s.services_stopped > 0 ? ` · 중지 ${s.services_stopped}` : ""}` : undefined)}
          {svcs.length === 0
            ? empty(s.first_seen_at ? "지정된 감시 서비스가 없습니다. 서버 config.env 의 SERVICES 에 이름[:포트] 를 적으면 여기 보입니다." : "-")
            : svcs.map((v) => svcRow(v, true))}
        </>
      )}
      {(isEsxi || vms.length > 0) && (
        <>
          {secTitle("VM", vms.length > 0 ? `${vms.length}개 · 실행 ${vms.filter((v) => v.state === "running").length}` : undefined)}
          {vms.length === 0 ? empty("-") : vms.map((v) => svcRow(v, false))}
        </>
      )}
    </>
  );

  const storage = (
    <>
      {secTitle("저장소", hw ? `한 줄 = 디스크 한 개 · 로컬 ${hw.disks.length || hw.mounts.filter((m) => m.device).length} · 원격 ${hw.mounts.filter((m) => !m.device).length}${hw.mounts[0] ? ` · ${timeAgo(hw.mounts[0].updated_at)}` : ""}` : undefined)}
      <StorageTable hw={hw} reported={!!s.first_seen_at} />
    </>
  );

  const log = (
    <>
      {secTitle("최근 이벤트", "에이전트가 보낸 비정상 종료 · 장비 교체")}
      {events.length === 0 ? empty("비정상 종료 이벤트가 없습니다.") : events.map((e) => (
        <div key={e.idx} style={rowLine}>
          <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            <span style={{ color: e.event_type === "hardware_replaced" ? c.warningSoftText : c.dangerSoftText, fontWeight: 600 }}>{e.event_type === "hardware_replaced" ? "장비 교체" : e.event_type}</span>
            <span style={{ color: c.textMuted }}> {e.detail}</span>
          </span>
          <span style={{ color: c.textMuted, fontSize: theme.fontSize.sm, whiteSpace: "nowrap" }}>{formatDateTime(e.event_at)}</span>
        </div>
      ))}
      {secTitle("장비 이력", `IP 변경 · 부품 교체 같은 기록${canManage ? " — 추가 · 삭제는 [정보 수정]" : ""}`)}
      {history.length === 0 ? empty("기록이 없습니다.") : history.map((h) => (
        <div key={h.idx} style={rowLine}>
          <span style={{ minWidth: 0 }}>
            <span style={{ color: c.textMuted, fontSize: theme.fontSize.sm, marginRight: "8px", whiteSpace: "nowrap" }}>{h.happened_at}</span>
            <span>{h.content}</span>
          </span>
          <span style={{ color: c.textMuted, fontSize: theme.fontSize.sm, whiteSpace: "nowrap" }}>{h.author}</span>
        </div>
      ))}
    </>
  );

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: "overview", label: "개요" },
    { key: "services", label: svcTabLabel, count: svcTabCount },
    { key: "storage", label: "저장소" },
    { key: "log", label: "기록" },
  ];
  const tabBtn = (t: { key: Tab; label: string; count?: number }) => {
    const on = tab === t.key;
    return (
      <button
        key={t.key}
        type="button"
        role="tab"
        aria-selected={on}
        onClick={() => setTab(t.key)}
        style={{
          height: "40px", padding: "0 14px", display: "inline-flex", alignItems: "center", gap: "6px",
          border: 0, borderBottom: `2px solid ${on ? c.primary : "transparent"}`, marginBottom: "-1px", background: "none",
          color: on ? c.primarySoftText : c.textSecondary, fontWeight: on ? 600 : 400,
          fontSize: theme.fontSize.base, fontFamily: theme.fontFamily, cursor: "pointer",
        }}
      >
        {t.label}
        {t.count !== undefined && <span style={{ color: c.textMuted, fontWeight: 400 }}>{t.count}</span>}
      </button>
    );
  };

  // 머리 · 탭 · 단추 줄은 고정, 탭 내용만 스크롤
  const shell: CSSProperties = { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 };

  return (
    <div style={shell}>
      <header style={{ flex: "none", padding: "16px 24px 0" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", minHeight: "32px" }}>
          <h2 style={{ margin: 0, fontSize: theme.fontSize.xl, fontWeight: 600, color: c.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{serverTitle(s)}</h2>
          <StateBadge server={s} />
          {pending && <Chip>승인 대기</Chip>}
          <span style={{ flex: 1 }} />
          <Button variant="ghost" size="sm" icon="x" aria-label="상세 닫기" onClick={onClose} />
        </div>
        <div style={{ marginTop: "2px", fontSize: theme.fontSize.sm, color: c.textMuted }}>
          {subParts.map((t, i) => <span key={i}>{i > 0 && " · "}<span style={i === 0 ? mono : undefined}>{t}</span></span>)}
        </div>
        {(bad || pending || s.state === "unreported") && (
          <div style={{
            marginTop: "12px", padding: "10px 12px", borderRadius: theme.radius.md, fontSize: theme.fontSize.sm,
            background: bad ? (s.state === "danger" ? c.dangerSoft : c.warningSoft) : c.surfaceMuted,
            color: bad ? (s.state === "danger" ? c.dangerSoftText : c.warningSoftText) : c.textSecondary,
            display: "flex", flexDirection: "column", gap: "4px",
          }}>
            {bad && <div><b style={{ fontWeight: 600 }}>{s.state === "danger" ? "위험" : "경고"} 사유</b> — {stateReasons(s).join(" · ")}</div>}
            {s.state === "unreported" && (
              <div>
                {s.first_seen_at
                  ? `에이전트(argus) 보고가 끊겼습니다 — 마지막 수신 ${timeAgo(s.updated_at)}. 서버가 꺼졌거나 네트워크 · 에이전트가 멈춘 상태입니다. 일부러 꺼 둔 장비면 [정보 수정]에서 "오프라인" 으로 두세요.`
                  : "에이전트(argus) 보고가 아직 없습니다. 에이전트를 설치해야 상태가 올라옵니다."}
              </div>
            )}
            {pending && <div><b style={{ fontWeight: 600 }}>승인 대기</b> — 에이전트가 자동 등록한 서버입니다. [승인]으로 관리 팀을 정하세요.</div>}
          </div>
        )}
        <div role="tablist" aria-label="상세 보기" style={{ display: "flex", marginTop: "8px", borderBottom: `1px solid ${c.border}` }}>
          {tabs.map(tabBtn)}
        </div>
      </header>

      <div role="tabpanel" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: tab === "overview" ? "16px 24px 24px" : "0 24px 24px" }}>
        {tab === "overview" ? overview : tab === "services" ? services : tab === "storage" ? storage : log}
      </div>

      <footer style={{ flex: "none", display: "flex", alignItems: "center", gap: "8px", padding: "12px 24px", borderTop: `1px solid ${c.border}`, background: c.surface }}>
        {pending && canManage && <Button onClick={() => onEdit(s)} title="관리 팀을 정하고 저장하면 승인됩니다">승인</Button>}
        {s.state === "unreported" && !s.first_seen_at && <Button variant="secondary" onClick={() => setInstallOpen(true)}>에이전트 설치</Button>}
        {canCred && <Button variant="secondary" onClick={() => setCredOpen(true)}>접속 정보</Button>}
        {canManage && <Button variant="secondary" onClick={() => onEdit(s)}>정보 수정</Button>}
        {canManage && <span style={{ marginLeft: "auto", fontSize: theme.fontSize.sm, color: c.textMuted }}>삭제는 [정보 수정] 창 안에</span>}
      </footer>

      <InstallGuideModal isOpen={installOpen} onClose={() => setInstallOpen(false)} intro={<span><b style={mono}>{s.ip}</b> 에 에이전트(argus)를 설치하는 순서입니다. 설치 뒤 1~2분이면 상태가 올라옵니다.</span>} />
      <Modal isOpen={credOpen} onClose={closeCred} title="접속 정보">
        {cred ? (
          cred.length === 0 ? <p style={{ margin: 0, color: theme.colors.textMuted, fontSize: theme.fontSize.sm }}>등록된 계정이 없습니다. "정보 수정"에서 접속 계정을 추가하세요.</p> : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: theme.fontSize.base }}>
              <thead><tr>{["방법", "포트", "계정", "비밀번호"].map((h) => <th key={h} style={{ textAlign: "left", padding: "4px 8px", fontSize: theme.fontSize.sm, color: theme.colors.textMuted, borderBottom: `1px solid ${theme.colors.border}` }}>{h}{h === "계정" && <HoverCard content={<span>AD 계정인 경우 <b style={mono}>[ID]@ad.inca</b> 로 접속하세요</span>}><span aria-label="도움말" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: "15px", height: "15px", marginLeft: "6px", borderRadius: "50%", border: `1px solid ${theme.colors.textMuted}`, color: theme.colors.textMuted, fontSize: "10px", fontWeight: 700, cursor: "help", verticalAlign: "middle" }}>?</span></HoverCard>}</th>)}</tr></thead>
              <tbody>{cred.map((c, i) => (
                <tr key={i}>
                  <td style={{ padding: "6px 8px" }}>{c.access}</td>
                  <td style={{ padding: "6px 8px", ...mono }}>{c.port ?? "-"}</td>
                  <td style={{ padding: "6px 8px", ...mono }}>{c.account ?? "-"}</td>
                  <td style={{ padding: "6px 8px", ...mono }}>{c.password ?? "-"}{c.password && <button type="button" title="복사" onClick={() => { navigator.clipboard.writeText(c.password ?? "").catch(() => {}); }} style={{ marginLeft: "6px", border: "none", background: "none", color: theme.colors.textMuted, cursor: "pointer" }}>⧉</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          )
        ) : (
          <form onSubmit={handleCred}>
            <p style={{ margin: "0 0 12px", fontSize: theme.fontSize.sm, color: theme.colors.textMuted }}>본인 비밀번호로 다시 인증합니다. 조회는 감사 로그에 남습니다.</p>
            <Input label="내 비밀번호" type="password" value={myPw} onChange={(e) => { setMyPw(e.target.value); setCredError(null); }} autoComplete="current-password" autoFocus error={credError ?? undefined} />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "4px" }}>
              <Button type="button" variant="secondary" onClick={closeCred}>취소</Button>
              <Button type="submit" disabled={credBusy || !myPw} busy={credBusy} busyLabel="확인 중…">확인</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
