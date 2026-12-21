import type { GuideConfig } from "@common/components/GuideTour";
import { AppLayout } from "@common/components/AppLayout";
import { TABLE_ROW_H, TABLE_THEAD_H } from "@common/components/BaseTable";
import { Button } from "@common/components/Button";
import { Drawer } from "@common/components/Drawer";
import { ErrorBanner } from "@common/components/ErrorBanner";
import { PagedTable } from "@common/components/PagedTable";
import { TableBlock } from "@common/components/TableBlock";
import { useAppAccess } from "@common/hooks/useAuth";
import { useFeatures } from "@common/hooks/useFeatures";
import { LAYOUT, useFixedPageSize } from "@common/hooks/useFixedPageSize";
import { usePagedNav } from "@common/hooks/usePagedNav";
import { useThemeStore } from "@common/stores/themeStore";
import { useCallback, useRef, useEffect, useState } from "react";
import { ServerDetail } from "../components/ServerDetail";
import { ServerForm } from "../components/ServerForm";
import { ServerSearchBar, type ServerFilters } from "../components/ServerSearchBar";
import { ServerStats } from "../components/ServerStats";
import { useServerColumns } from "../components/ServerTable";
import { ServerMap } from "../components/ServerMap";
import { SERVER_APP, ServerFeature } from "../features";
import { useServerNavItems } from "../navigation";
import { buildServersCsv, downloadCsv } from "../utils/csv";
import { createServer, getServer, getServers, updateServer, getAllServers } from "../services/serverService";
import { InstallGuideModal } from "../components/InstallGuide";
import type { Server, ServerState, ServerWriteRequest } from "../types/server";

/** 숫자 칸 한 줄(56) + 사이 16 을 표 카드(검색 줄 · 상태 띠 안) 겹 높이에 더한다 */
const STATS_H = 56 + 16;
const OVERHEAD =
  LAYOUT.HEADER_H + LAYOUT.FOOTER_H + LAYOUT.MAIN_PAD_Y + STATS_H + LAYOUT.TABLE_BLOCK_BORDER_Y +
  LAYOUT.SEARCHBAR_H + LAYOUT.FILTER_ROW_H + TABLE_THEAD_H + LAYOUT.PAGINATION_H;

/** 자동 새로고침 주기 — 에이전트 보고 주기(60초)와 맞춘다 */
const REFRESH_MS = 60_000;

const LIST_GUIDE: GuideConfig = {
  id: "server/list@2",
  steps: [
    { target: "sidebar", title: "메뉴", body: "모니터링에 서버 목록 · 에이전트(설치 · 버전)가 있습니다. 권한이 있으면 기록에 열람 기록도 보입니다." },
    { target: "server-stats", title: "상태 요약", body: "전체 서버를 정상 · 경고·위험 · 미수신 · 오프라인 · 승인 대기로 나눠 셉니다. 맵 · 표 어느 쪽에서나 위에 한 줄로 보입니다. 1분마다 저절로 새로 고칩니다." },
    { target: "server-search", title: "검색", body: "이름 · 호스트명 · IP · 용도, OS, 팀으로 찾습니다." },
    { target: "server-chips", title: "상태로 거르기", body: "누르면 그 상태의 서버만 봅니다(맵에서는 안 맞는 서버만 흐려집니다). 승인 대기는 에이전트가 자동 등록해 아직 관리 팀이 안 정해진 서버입니다." },
    { target: "server-actions", title: "새로고침 · CSV · 등록", body: "지금 바로 새로 고치거나, 등록된 서버 전부를 CSV(Excel)로 받습니다. 권한이 있으면 서버를 직접 등록할 수 있습니다." },
    { target: "server-view", title: "표 · 맵", body: "표로 보거나, 설치 위치로 묶은 맵으로 봅니다. 맵에서는 위치가 다른 서버의 IP 이면 그 서버(호스트) 위의 VM 으로 선을 잇습니다. 범례와 맞춤은 맵 아래 띠에 있습니다." },
    { target: "server-table", title: "서버 목록", body: "표는 상태 · 이름 · IP · 용도 · 자원(CPU · 메모리 · 디스크) · 마지막 수신입니다. 줄(맵에서는 점)을 누르면 오른쪽 서랍에 상세가 열리고, 개요 · 서비스/VM · 저장소 · 기록 탭으로 나뉩니다. 팀 · OS 는 개요에 있습니다." },
  ],
};

type ViewMode = "table" | "map";
const VIEW_KEY = "server.listView";

export function ServerListPage() {
  useAppAccess(SERVER_APP);
  const { theme } = useThemeStore();
  const navItems = useServerNavItems();
  const { can } = useFeatures(SERVER_APP);
  const [filters, setFilters] = useState<ServerFilters>({});
  const [mode, setMode] = useState<ViewMode>(() => (localStorage.getItem(VIEW_KEY) === "table" ? "table" : "map"));
  const changeMode = (m: ViewMode) => { setMode(m); localStorage.setItem(VIEW_KEY, m); };
  const [state, setState] = useState<ServerState | "">("");
  const [selected, setSelected] = useState<Server | null>(null);
  const [editing, setEditing] = useState<Server | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);   // 드로어 안 접속 정보 모달
  const [reloadKey, setReloadKey] = useState(0);
  const [lastSync, setLastSync] = useState<Date>(new Date());
  const [installFor, setInstallFor] = useState<Server | null>(null);   // 등록 직후 에이전트 설치 안내
  const columns = useServerColumns();
  const pageSize = useFixedPageSize({ overhead: OVERHEAD, rowHeight: TABLE_ROW_H });
  const filterKey = JSON.stringify({ ...filters, state });

  const fetcher = useCallback(
    (cursor: string | undefined, snapshotIdx: number | undefined, size: number) =>
      getServers({ ...filters, state: state || undefined }, cursor, snapshotIdx, size),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filterKey],
  );
  const nav = usePagedNav<Server>({ fetcher, size: pageSize, deps: [filterKey] });

  // 자동 새로고침: 목록은 nav.refresh (기존 행 유지 → 깜빡임 없음), 카드·드로어는 reloadKey 로 다시 읽는다
  const refresh = useCallback(() => { void nav.refresh(); setReloadKey((k) => k + 1); setLastSync(new Date()); }, [nav.refresh]);
  // 정보 수정·접속 정보 모달이 열려 있는 동안은 건너뛴다 (입력 중 끊기거나 비밀번호를 다시 묻던 것). 닫으면 다음 주기부터
  const pauseRef = useRef(false);
  pauseRef.current = formOpen || detailModalOpen;
  useEffect(() => {
    const t = setInterval(() => { if (!pauseRef.current) refresh(); }, REFRESH_MS);
    return () => clearInterval(t);
  }, [refresh]);

  // 맵: 배치는 전체 서버로, 검색 · 상태 칩은 맞는 서버만 진하게 (안 맞는 서버를 빼면 모양이 매번 바뀐다)
  const [mapAll, setMapAll] = useState<Server[]>([]);
  const [mapMatch, setMapMatch] = useState<Set<number> | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const filtered = Object.keys(filters).length > 0 || state !== "";
  useEffect(() => {
    if (mode !== "map") return;
    let alive = true;
    setMapLoading(true);
    Promise.all([
      getAllServers(),
      filtered ? getAllServers({ ...filters, state: state || undefined }) : Promise.resolve(null),
    ])
      .then(([all, hit]) => { if (!alive) return; setMapAll(all); setMapMatch(hit ? new Set(hit.map((s) => s.idx)) : null); setMapError(null); })
      .catch(() => { if (alive) setMapError("서버 목록을 불러오지 못했습니다. 1분 뒤 저절로 다시 읽습니다."); })
      .finally(() => { if (alive) setMapLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, filterKey, reloadKey]);

  // 드로어가 열린 채 새로고침되면 선택 서버도 최신으로
  useEffect(() => {
    if (!selected) return;
    getServer(selected.idx).then(setSelected).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  const [csvBusy, setCsvBusy] = useState(false);
  const exportCsv = async () => {
    setCsvBusy(true);
    try {
      const all = await getAllServers();
      const d = new Date(); const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
      downloadCsv(buildServersCsv(all), `servers-${ymd}.csv`);
    } finally { setCsvBusy(false); }
  };

  const submitForm = async (data: ServerWriteRequest): Promise<Server | void> => {
    try {
      let result: Server;
      if (editing) {
        result = await updateServer(editing.idx, data);
        setSelected(result);
        setFormOpen(false); setEditing(null); refresh();   // 같은 페이지 다시 읽기 + 드로어(이력 포함) 다시 읽기
      } else {
        result = await createServer(data);
        setInstallFor(result);
        setFormOpen(false); setEditing(null);
        nav.reset(); setReloadKey((k) => k + 1); setLastSync(new Date());   // 새 서버는 snapshot 밖이라 refresh 로는 안 보임 — 첫 페이지부터 새 snapshot 으로
      }
      return result;
    } catch { /* interceptor alert */ }
  };

  const toolbar = (
    <ServerSearchBar
      onSearch={setFilters}
      state={state}
      onStateChange={setState}
      view={<ViewSwitch mode={mode} onChange={changeMode} />}
      actions={
        <>
          <span style={{ color: theme.colors.textMuted, fontSize: theme.fontSize.sm, whiteSpace: "nowrap" }}>{lastSync.toLocaleTimeString()} 갱신</span>
          <Button variant="ghost" size="sm" icon="update" onClick={refresh} disabled={nav.loading}>새로고침</Button>
          <Button variant="secondary" size="sm" onClick={exportCsv} busy={csvBusy} busyLabel="CSV 만드는 중…" title="등록된 서버 전부를 CSV 로 (Excel 에서 바로 열림)">CSV</Button>
          {can(ServerFeature.MANAGE) && <Button icon="plus" onClick={() => { setEditing(null); setFormOpen(true); }}>서버 등록</Button>}
        </>
      }
    />
  );

  return (
    <AppLayout
      title="서버 목록"
      description="설치 위치로 묶은 맵이나 표로 서버 상태를 봅니다. 1분마다 저절로 새로 고칩니다."
      appName="서버"
      sidebarItems={navItems}
      version={__APP_VERSION__}
      contentMaxWidth="none"
      guide={LIST_GUIDE}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "16px", flex: 1, minHeight: 0 }}>
        <ServerStats reloadKey={reloadKey} />
        {mode === "map" ? (
          <TableBlock guide="server-table" style={{ minHeight: "520px" }}>
            {toolbar}
            {mapError && <ErrorBanner onRetry={refresh}>{mapError}</ErrorBanner>}
            <ServerMap servers={mapAll} match={mapMatch} onSelect={setSelected} loading={mapLoading} />
          </TableBlock>
        ) : (
          <PagedTable
            guide="server-table"
            nav={nav}
            columns={columns}
            rowKey={(s) => s.idx}
            onRowClick={setSelected}
            isSelected={(s) => s.idx === selected?.idx}
            toolbar={toolbar}
            error={nav.error}
            onRetry={refresh}
            empty="조건에 맞는 서버가 없습니다."
            emptyHint="다른 상태를 고르거나 초기화를 누르세요."
          />
        )}
      </div>

      <Drawer isOpen={selected !== null} onClose={() => setSelected(null)} width="720px">
        {selected && (
          <ServerDetail
            onModalChange={setDetailModalOpen}
            reloadKey={reloadKey}
            server={selected}
            onClose={() => setSelected(null)}
            onEdit={(s) => { setEditing(s); setFormOpen(true); }}
          />
        )}
      </Drawer>
      <InstallGuideModal
        isOpen={installFor !== null}
        onClose={() => setInstallFor(null)}
        intro={installFor && <span><b style={{ fontFamily: "ui-monospace, Menlo, monospace" }}>{installFor.ip}</b> 이(가) 등록되었습니다. 서버에 에이전트(argus)를 설치해야 상태가 올라옵니다. 설치 전까지는 "미수신"으로 표시됩니다.</span>}
      />
      <ServerForm
        isOpen={formOpen}
        onClose={() => { setFormOpen(false); setEditing(null); }}
        server={editing}
        onSubmit={submitForm}
        onDeleted={() => { setFormOpen(false); setEditing(null); setSelected(null); refresh(); }}
      />
    </AppLayout>
  );
}

/** 표 | 맵 전환 (두 칸 버튼, 상태 띠 오른쪽) */
function ViewSwitch({ mode, onChange }: { mode: ViewMode; onChange: (m: ViewMode) => void }) {
  const { theme } = useThemeStore();
  const c = theme.colors;
  const item = (m: ViewMode, label: string) => {
    const on = mode === m;
    return (
      <button
        key={m}
        type="button"
        aria-pressed={on}
        onClick={() => onChange(m)}
        style={{
          height: "24px", padding: "0 12px", border: "none", borderRadius: theme.radius.sm,
          background: on ? c.surface : "transparent",
          color: on ? c.text : c.textSecondary,
          fontWeight: on ? 600 : 400,
          boxShadow: on ? `0 0 0 1px ${c.border}` : "none",
          fontSize: theme.fontSize.sm, fontFamily: theme.fontFamily, cursor: "pointer",
        }}
      >{label}</button>
    );
  };
  return (
    <div data-guide="server-view" role="group" aria-label="보기 방식" style={{ display: "inline-flex", gap: 2, padding: 2, borderRadius: theme.radius.md, background: c.surfaceMuted }}>
      {item("table", "표")}
      {item("map", "맵")}
    </div>
  );
}
