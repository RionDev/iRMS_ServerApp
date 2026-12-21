import type { GuideConfig } from "@common/components/GuideTour";
import { AppLayout } from "@common/components/AppLayout";
import { BaseTable, type TableColumn } from "@common/components/BaseTable";
import { Button } from "@common/components/Button";
import { Chip } from "@common/components/StatusBadge";
import { TableBlock } from "@common/components/TableBlock";
import { TableEmptyState } from "@common/components/TableEmptyState";
import { useAppAccess } from "@common/hooks/useAuth";
import { useThemeStore } from "@common/stores/themeStore";
import { useEffect, useMemo, useState } from "react";
import { StateBadge } from "../components/StateBadge";
import { SERVER_APP } from "../features";
import { useServerNavItems } from "../navigation";
import { getAgentLatest, getAllServers } from "../services/serverService";
import type { AgentLatest, Server } from "../types/server";
import { AGENT_PLATFORMS, agentPlatform, compareVersion, serverTitle, timeAgo } from "../utils/format";

const MONO = "ui-monospace, Menlo, Consolas, monospace";
import { InstallGuideModal } from "../components/InstallGuide";

/** "에이전트": 서버별 에이전트 버전 · 마지막 수신. 최신 버전은 플랫폼별(GitLab <플랫폼>/VERSION) — OS 문자열로 플랫폼을 정해 숫자 비교 */
const AGENT_GUIDE: GuideConfig = {
  id: "server/agents@2",
  steps: [
    { target: "agent-latest", title: "최신 버전 · 설치 명령", body: "위 줄에 플랫폼별 최신 에이전트 버전이 있습니다. [설치 명령 보기]는 새 서버에 에이전트를 까는 명령을 OS 별로 보여 줍니다. 설치 뒤 1~2분이면 서버 목록에 상태가 올라옵니다." },
    { target: "agent-table", title: "에이전트 상태", body: "서버마다 깔린 에이전트(argus) 버전과 마지막으로 보고한 시각입니다. '업데이트 필요'는 최신보다 낮은 버전, '미수신'은 보고가 안 오는 서버입니다. 서버 시계는 서버 상세 → 개요에 있습니다." },
  ],
};

export function AgentPage() {
  useAppAccess(SERVER_APP);
  const { theme } = useThemeStore();
  const navItems = useServerNavItems();
  const [servers, setServers] = useState<Server[] | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [latest, setLatest] = useState<AgentLatest | null>(null);

  useEffect(() => {
    let mounted = true;
    getAllServers().then((s) => mounted && setServers(s)).catch(() => mounted && setServers([]));
    getAgentLatest().then((l) => mounted && setLatest(l)).catch(() => mounted && setLatest(null));
    return () => { mounted = false; };
  }, []);

  // 플랫폼 최신을 모르면(설정 없음·조회 실패·해당 플랫폼 없음) "업데이트 필요" 를 띄우지 않는다
  const needsUpdate = (s: Server): boolean => {
    if (!latest?.available || !s.agent_version) return false;
    const p = agentPlatform(s.os); if (!p) return false;
    const lv = latest.versions[p]; if (!lv) return false;
    return compareVersion(s.agent_version, lv) < 0;
  };
  const latestList = useMemo(() => latest?.available ? AGENT_PLATFORMS.filter((p) => latest.versions[p]).map((p) => ({ p, v: latest.versions[p]! })) : [], [latest]);

  const muted = { color: theme.colors.textMuted };
  const columns: TableColumn<Server>[] = [
    { key: "name", label: "이름", render: (s) => <b style={{ fontWeight: 500 }}>{serverTitle(s)}</b> },
    { key: "hostname", label: "호스트명", width: "180px", render: (s) => s.hostname ? <span style={{ ...muted, fontFamily: MONO }}>{s.hostname}</span> : <span style={muted}>-</span> },
    { key: "ip", label: "IP", width: "160px", render: (s) => <span style={{ fontFamily: MONO }}>{s.ip}</span> },
    { key: "os", label: "OS", width: "240px", render: (s) => s.os ? <span title={s.os}>{s.os}</span> : <span style={muted}>-</span> },
    {
      key: "agent_version", label: "에이전트 버전", width: "220px",
      render: (s) => {
        if (s.state === "unreported") return <StateBadge server={s} />;
        if (s.state === "offline") return <StateBadge state="offline" label="꺼 둔 장비" />;
        if (!s.agent_version) return <StateBadge state="warning" label="구버전 (버전 미보고)" />;
        return needsUpdate(s)
          ? <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ fontFamily: MONO }}>{s.agent_version}</span><StateBadge state="warning" label="업데이트 필요" /></span>
          : <span style={{ fontFamily: MONO }}>{s.agent_version}</span>;
      },
    },
    { key: "updated_at", label: "마지막 수신", width: "96px", render: (s) => <span style={muted}>{s.first_seen_at ? timeAgo(s.updated_at) : "-"}</span> },
  ];

  const c = theme.colors;
  return (
    <AppLayout
      title="에이전트"
      description="서버마다 깔린 에이전트(argus) 버전과 마지막 보고 시각입니다. 새 서버에 깔 명령도 여기서 봅니다."
      appName="서버"
      sidebarItems={navItems}
      version={__APP_VERSION__}
      contentMaxWidth="none"
      guide={AGENT_GUIDE}
    >
      <TableBlock style={{ flex: "none" }} guide="agent-table">
        <div data-guide="agent-latest" style={{ display: "flex", alignItems: "center", gap: "10px", height: "56px", padding: "0 16px", borderBottom: `1px solid ${c.border}`, minWidth: 0 }}>
          <span style={{ fontSize: theme.fontSize.sm, color: c.textSecondary, fontWeight: 600, whiteSpace: "nowrap" }}>최신 버전</span>
          {latest === null ? (
            <span style={{ fontSize: theme.fontSize.sm, color: c.textMuted }}>확인 중…</span>
          ) : latestList.length === 0 ? (
            <span style={{ fontSize: theme.fontSize.sm, color: c.textMuted }}>알 수 없음 (GitLab 설정 없음)</span>
          ) : (
            latestList.map(({ p, v }) => <Chip key={p}>{p} <span style={{ fontFamily: MONO }}>{v}</span></Chip>)
          )}
          {latest?.stale && <span style={{ fontSize: theme.fontSize.sm, color: c.warningSoftText }}>GitLab 조회 실패 — 마지막 값</span>}
          <span style={{ flex: 1, minWidth: 0, fontSize: theme.fontSize.sm, color: c.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "right" }}>
            이보다 낮으면 "업데이트 필요" 로 보입니다
          </span>
          <Button onClick={() => setGuideOpen(true)}>설치 명령 보기</Button>
        </div>
        <BaseTable items={servers ?? []} columns={columns} rowKey={(s) => s.idx} />
        {servers === null && <TableEmptyState>불러오는 중…</TableEmptyState>}
        {servers !== null && servers.length === 0 && <TableEmptyState>서버가 없습니다.</TableEmptyState>}
      </TableBlock>
      <InstallGuideModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} />
    </AppLayout>
  );
}
