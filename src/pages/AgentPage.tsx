import type { GuideConfig } from "@common/components/GuideTour";
import { AppLayout } from "@common/components/AppLayout";
import { BaseTable, type TableColumn } from "@common/components/BaseTable";
import { Button } from "@common/components/Button";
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
import { AGENT_PLATFORMS, agentPlatform, compareVersion, driftLabel, timeAgo } from "../utils/format";
import { InstallGuideModal } from "../components/InstallGuide";

/** "에이전트": 서버별 에이전트 버전 · 마지막 수신. 최신 버전은 플랫폼별(GitLab <플랫폼>/VERSION) — OS 문자열로 플랫폼을 정해 숫자 비교 */
const AGENT_GUIDE: GuideConfig = {
  id: "server/agents",
  steps: [
    { target: "agent-table", title: "에이전트 상태", body: "서버마다 깔린 에이전트(argus) 버전과 마지막으로 보고한 시각입니다. '업데이트 필요'는 최신보다 낮은 버전, '미수신'은 보고가 안 오는 서버입니다. 서버 시계가 1분 넘게 틀리면 노란색으로 보입니다." },
    { target: "agent-install", title: "설치 명령", body: "새 서버에 에이전트를 까는 명령을 OS 별로 보여 줍니다. 설치 뒤 1~2분이면 서버 목록에 상태가 올라옵니다." },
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
  const latestLine = useMemo(() => latest?.available
    ? AGENT_PLATFORMS.filter((p) => latest.versions[p]).map((p) => `${p} ${latest.versions[p]}`).join(" · ") + (latest.stale ? " (GitLab 조회 실패 — 마지막 값)" : "")
    : null, [latest]);

  const muted = { color: theme.colors.textMuted };
  const columns: TableColumn<Server>[] = [
    { key: "hostname", label: "호스트명", render: (s) => s.hostname ?? s.purpose ?? <span style={muted}>-</span>, cellStyle: { textAlign: "left" } },
    { key: "ip", label: "IP", render: (s) => <span style={{ fontFamily: "ui-monospace, Menlo, Consolas, monospace" }}>{s.ip}</span> },
    { key: "os", label: "OS", render: (s) => s.os ?? <span style={muted}>-</span> },
    {
      key: "agent_version", label: "에이전트 버전",
      render: (s) => {
        if (s.state === "unreported") return <StateBadge server={s} />;
        if (s.state === "offline") return <StateBadge state="offline" label="꺼 둔 장비" />;
        if (!s.agent_version) return <StateBadge state="warning" label="구버전 (버전 미보고)" />;
        return needsUpdate(s)
          ? <span>{s.agent_version} <StateBadge state="warning" label="업데이트 필요" /></span>
          : <span>{s.agent_version}</span>;
      },
    },
    { key: "time_drift_sec", label: "서버 시계", render: (s) => <span style={s.time_drift_sec != null && Math.abs(s.time_drift_sec) > 60 ? { color: theme.colors.warning } : muted}>{driftLabel(s.time_drift_sec)}</span> },
    { key: "updated_at", label: "마지막 수신", render: (s) => <span style={muted}>{s.first_seen_at ? timeAgo(s.updated_at) : "-"}</span> },
  ];

  return (
    <AppLayout title="에이전트" appName="서버" sidebarItems={navItems} version={__APP_VERSION__} contentMaxWidth="1400px" guide={AGENT_GUIDE}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", gap: "8px" }}>
        <span style={{ color: theme.colors.textMuted, fontSize: theme.fontSize.base }}>
          각 서버에 설치된 argus 에이전트 상태{latestLine && ` · 최신 ${latestLine}`}
        </span>
        <span data-guide="agent-install" style={{ display: "inline-flex" }}>
          <Button variant="secondary" onClick={() => setGuideOpen(true)}>설치 명령 보기</Button>
        </span>
      </div>
      <TableBlock style={{ flex: "none" }} guide="agent-table">
        <BaseTable items={servers ?? []} columns={columns} rowKey={(s) => s.idx} />
        {servers === null && <TableEmptyState>로딩 중...</TableEmptyState>}
        {servers !== null && servers.length === 0 && <TableEmptyState>서버가 없습니다.</TableEmptyState>}
      </TableBlock>
      <InstallGuideModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} />
    </AppLayout>
  );
}
