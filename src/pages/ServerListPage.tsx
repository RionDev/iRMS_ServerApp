import type { GuideConfig } from "@common/components/GuideTour";
import { AppLayout } from "@common/components/AppLayout";
import { TABLE_ROW_H, TABLE_THEAD_H } from "@common/components/BaseTable";
import { Button } from "@common/components/Button";
import { Drawer } from "@common/components/Drawer";
import { Pagination } from "@common/components/Pagination";
import { TableBlock } from "@common/components/TableBlock";
import { TableEmptyState } from "@common/components/TableEmptyState";
import { useAppAccess } from "@common/hooks/useAuth";
import { useFeatures } from "@common/hooks/useFeatures";
import { LAYOUT, useFixedPageSize } from "@common/hooks/useFixedPageSize";
import { usePagedNav } from "@common/hooks/usePagedNav";
import { useThemeStore } from "@common/stores/themeStore";
import { useCallback, useRef, useEffect, useMemo, useState } from "react";
import { ServerDetail } from "../components/ServerDetail";
import { ServerForm } from "../components/ServerForm";
import { ServerSearchBar, type ServerFilters } from "../components/ServerSearchBar";
import { ServerStats } from "../components/ServerStats";
import { ServerTable } from "../components/ServerTable";
import { ServerMap } from "../components/ServerMap";
import { SERVER_APP, ServerFeature } from "../features";
import { useServerNavItems } from "../navigation";
import { buildServersCsv, downloadCsv } from "../utils/csv";
import { createServer, getServer, getServers, updateServer, getAllServers } from "../services/serverService";
import { InstallGuideModal } from "../components/InstallGuide";
import type { Server, ServerState, ServerWriteRequest } from "../types/server";

/** 통계 카드 행(≈76) + 칩 행(≈44) 을 overhead 에 더한다 */
const STATS_H = 76 + 16;
const CHIPS_H = 44;
const TABLEBLOCK_PAD_Y = 32;
const OVERHEAD =
  LAYOUT.HEADER_H + LAYOUT.FOOTER_H + LAYOUT.MAIN_PAD_Y + STATS_H + LAYOUT.SEARCHBAR_H + LAYOUT.SEARCHBAR_MARGIN +
  CHIPS_H + TABLEBLOCK_PAD_Y + TABLE_THEAD_H + LAYOUT.PAGINATION_H;

/** 자동 새로고침 주기 — 에이전트 보고 주기(60초)와 맞춘다 */
const REFRESH_MS = 60_000;

const LIST_GUIDE: GuideConfig = {
  id: "server/list",
  steps: [
    { target: "sidebar", title: "메뉴", body: "서버 목록, 에이전트(설치·버전) 화면을 오갑니다. 권한이 있으면 열람 기록도 보입니다." },
    { target: "server-stats", title: "상태 요약", body: "전체 서버를 정상 · 경고·위험 · 미수신 · 오프라인 · 승인 대기로 나눠 셉니다. 1분마다 저절로 새로 고칩니다." },
    { target: "server-search", title: "검색", body: "팀, OS, 이름 · 호스트명 · IP · 용도로 찾습니다." },
    { target: "server-chips", title: "상태로 거르기", body: "누르면 그 상태의 서버만 봅니다. 승인 대기는 에이전트가 자동 등록해 아직 관리 팀이 안 정해진 서버입니다." },
    { target: "server-actions", title: "새로고침 · CSV · 등록", body: "지금 바로 새로 고치거나, 등록된 서버 전부를 CSV(Excel)로 받습니다. 권한이 있으면 서버를 직접 등록할 수 있습니다." },
    { target: "server-view", title: "표 · 맵", body: "표로 보거나, 설치 위치로 묶은 맵으로 봅니다. 맵에서는 위치가 다른 서버의 IP 이면 그 서버(호스트) 위의 VM 으로 선을 잇습니다." },
    { target: "server-table", title: "서버 목록", body: "줄(맵에서는 점)을 누르면 오른쪽에 상세가 열립니다. CPU · 메모리 · 디스크 상태와 서비스, 접속 정보(본인 비밀번호로 다시 확인), 승인 · 정보 수정이 거기 있습니다." },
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
  const pageSize = useFixedPageSize({ overhead: OVERHEAD, rowHeight: TABLE_ROW_H });
  const filterKey = JSON.stringify({ ...filters, state });

  const fetcher = useCallback(
    (cursor: string | undefined, snapshotIdx: number | undefined, size: number) =>
      getServers({ q: filters.q, os: filters.os, state: state || undefined }, cursor, snapshotIdx, size),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filterKey],
  );
  const nav = usePagedNav<Server>({ fetcher, size: pageSize, deps: [filterKey] });

  const items = nav.items;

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
  const filtered = Object.keys(filters).length > 0 || state !== "";
  useEffect(() => {
    if (mode !== "map") return;
    let alive = true;
    setMapLoading(true);
    Promise.all([
      getAllServers(),
      filtered ? getAllServers({ ...filters, state: state || undefined }) : Promise.resolve(null),
    ])
      .then(([all, hit]) => { if (!alive) return; setMapAll(all); setMapMatch(hit ? new Set(hit.map((s) => s.idx)) : null); })
      .catch(() => {})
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

  return (
    <AppLayout title="서버 목록" appName="서버" sidebarItems={navItems} version={__APP_VERSION__} contentMaxWidth="1400px" guide={LIST_GUIDE}>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: "min(900px, calc(100vh - 180px))" }}>
        <ServerStats reloadKey={reloadKey} />
        <ServerSearchBar
          onSearch={setFilters}
          state={state}
          onStateChange={setState}
          actions={
            <>
              <ViewSwitch mode={mode} onChange={changeMode} />
              <span style={{ color: theme.colors.textMuted, fontSize: theme.fontSize.sm }}>갱신 {lastSync.toLocaleTimeString()}</span>
              <Button variant="secondary" onClick={refresh} disabled={nav.loading}>새로고침</Button>
              <Button variant="secondary" onClick={exportCsv} disabled={csvBusy} title="등록된 서버 전부를 CSV 로 (Excel 에서 바로 열림)">{csvBusy ? "CSV 만드는 중…" : "CSV"}</Button>
              {can(ServerFeature.MANAGE) && <Button onClick={() => { setEditing(null); setFormOpen(true); }}>서버 등록</Button>}
            </>
          }
        />
        {mode === "map" ? (
          <div data-guide="server-table" style={{ display: "flex", flex: 1 }}>
            <ServerMap servers={mapAll} match={mapMatch} onSelect={setSelected} loading={mapLoading} />
          </div>
        ) : (
        <TableBlock guide="server-table">
          <ServerTable servers={items} onSelect={setSelected} />
          {nav.loading && items.length === 0 && <TableEmptyState>로딩 중...</TableEmptyState>}
          {!nav.loading && items.length === 0 && <TableEmptyState>서버가 없습니다.</TableEmptyState>}
          <div style={{ marginTop: "auto" }}>
            <Pagination page={nav.page} totalPages={nav.totalPages} total={nav.total} totalCapped={nav.totalCapped}
              hasPrev={nav.hasPrev} hasNext={nav.hasNext} onPrev={nav.prev} onNext={nav.next} loading={nav.loading} />
          </div>
        </TableBlock>
        )}
      </div>

      <Drawer isOpen={selected !== null} onClose={() => setSelected(null)} width="900px">
        {selected && (
          <ServerDetail
            onModalChange={setDetailModalOpen}
            reloadKey={reloadKey}
            server={selected}
            onClose={() => setSelected(null)}
            onEdit={(s) => { setEditing(s); setFormOpen(true); }}
            onAfterDelete={refresh}
          />
        )}
      </Drawer>
      <InstallGuideModal
        isOpen={installFor !== null}
        onClose={() => setInstallFor(null)}
        intro={installFor && <span><b style={{ fontFamily: "ui-monospace, Menlo, monospace" }}>{installFor.ip}</b> 이(가) 등록되었습니다. 서버에 에이전트(argus)를 설치해야 상태가 올라옵니다. 설치 전까지는 "미수신"으로 표시됩니다.</span>}
      />
      <ServerForm isOpen={formOpen} onClose={() => { setFormOpen(false); setEditing(null); }} server={editing} onSubmit={submitForm} />
    </AppLayout>
  );
}

/** 표 | 맵 전환 (두 칸 버튼) */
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
          padding: "4px 12px", border: "none", borderRadius: 999,
          background: on ? c.surface : "transparent",
          color: on ? c.text : c.textMuted,
          fontWeight: on ? 600 : 400,
          boxShadow: on ? "0 1px 2px rgba(15,23,42,0.12)" : "none",
          fontSize: theme.fontSize.sm, fontFamily: theme.fontFamily, cursor: "pointer",
        }}
      >{label}</button>
    );
  };
  return (
    <div data-guide="server-view" role="group" aria-label="보기 방식" style={{ display: "inline-flex", gap: 2, padding: 2, borderRadius: 999, background: c.surfaceMuted, border: `1px solid ${c.border}` }}>
      {item("table", "표")}
      {item("map", "맵")}
    </div>
  );
}
