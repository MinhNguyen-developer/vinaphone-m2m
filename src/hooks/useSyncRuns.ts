import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { message } from "antd";
import { syncRunsApi, type StartSyncInput, type SyncRunEvent, type SyncRunView, type SyncRunsParams, type SyncIssuesParams, type SyncPage } from "../api/sync-runs.api";
import { getSyncRequestError, isSyncActive, reduceSyncRun } from "../utils/syncRuns";
import { queryKeys } from "./queryKeys";

function syncRequestError(error: unknown) {
  // Raw transport errors/configuration never reach the UI. The server filters
  // response.message; source policy exposes this additional detail only in dev.
  return isAxiosError<{ message?: unknown }>(error)
    ? getSyncRequestError(error.response?.status, error.response?.data?.message, import.meta.env.DEV)
    : getSyncRequestError(undefined, undefined, import.meta.env.DEV);
}

function useSyncRunsController() {
  const qc = useQueryClient();
  const [run, setRun] = useState<SyncRunView | null>(null);
  const runRef = useRef<SyncRunView | null>(null);
  const [connected, setConnected] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [triggerError, setTriggerError] = useState<string>();
  const [lastSuccessfulRun, setLastSuccessfulRun] = useState<SyncRunView>();
  const { data: successful } = useQuery({
    queryKey: queryKeys.syncRuns.list({ status: "completed", page: 1, pageSize: 1 }),
    queryFn: () => syncRunsApi.list({ status: "completed", page: 1, pageSize: 1 }),
    staleTime: 60_000,
  });
  const latestSuccessful = lastSuccessfulRun && (!successful?.data[0] || lastSuccessfulRun.createdAt > successful.data[0].createdAt) ? lastSuccessfulRun : successful?.data[0];

  const accept = useCallback((event: SyncRunEvent) => {
    const previous = runRef.current;
    const next = reduceSyncRun(previous, event);
    runRef.current = next;
    setRun(next);
    if (next?.status === "completed") setLastSuccessfulRun(next);
    // Update open history details immediately; preserve a newer SSE revision if
    // an older REST response completes after this event.
    if (event.run) {
      const update = event.run;
      qc.setQueryData<SyncRunView>(queryKeys.syncRuns.detail(update.id), current => reduceSyncRun(current, event) ?? undefined);
      qc.setQueriesData<SyncPage<SyncRunView>>({ queryKey: queryKeys.syncRuns.lists }, current => current ? {
        ...current, data: current.data.map(item => item.id === update.id ? reduceSyncRun(item, event)! : item),
      } : current);
    }
  }, [qc]);

  useEffect(() => {
    const controller = new AbortController();
    let reconnectTimer: number | undefined;
    let refreshTimer: number | undefined;
    let lastRefresh = 0;
    const observed = new Map<string, { saved: number; status: string; revision: number; issues: number }>();
    const refresh = () => {
      lastRefresh = Date.now();
      const keys = [queryKeys.sims.all, queryKeys.masterSims.all, queryKeys.ratingPlans.all, queryKeys.groupSims.all,
        queryKeys.groups.all, queryKeys.alerts.all, ["dashboard"], queryKeys.syncRuns.all];
      for (const key of keys) void qc.invalidateQueries({ queryKey: key });
    };
    const scheduleRefresh = (immediate: boolean) => {
      if (immediate) {
        if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
        refreshTimer = undefined;
        refresh();
      } else if (refreshTimer === undefined) {
        refreshTimer = window.setTimeout(() => { refreshTimer = undefined; refresh(); }, Math.max(0, 5000 - (Date.now() - lastRefresh)));
      }
    };
    const onEvent = (event: SyncRunEvent) => {
      setConnected(true);
      setInitialized(true);
      const snapshot = event.run;
      if (snapshot) {
        const old = observed.get(snapshot.id);
        if (!old || snapshot.revision >= old.revision) {
          const terminal = !isSyncActive(snapshot);
          const changed = !old || old.saved !== snapshot.saved || old.status !== snapshot.status || old.issues !== snapshot.issueCount || event.type === "sync-issue";
          if (changed) scheduleRefresh(terminal && old?.status !== snapshot.status);
          observed.set(snapshot.id, { saved: snapshot.saved, status: snapshot.status, revision: snapshot.revision, issues: snapshot.issueCount });
        }
      }
      accept(event);
    };
    const reconnect = () => {
      if (controller.signal.aborted) return;
      setConnected(false);
      reconnectTimer = window.setTimeout(() => void connect(), 2000);
    };
    async function connect() {
      try { await syncRunsApi.subscribe(onEvent, controller.signal); reconnect(); }
      catch { reconnect(); }
    }
    void connect();
    return () => {
      controller.abort();
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
    };
  }, [accept, qc]);

  const start = useMutation({
    mutationFn: (input: StartSyncInput) => syncRunsApi.start(input),
    onMutate: () => setTriggerError(undefined),
    onSuccess: result => { accept({ type: "sync-run", run: result.run }); void qc.invalidateQueries({ queryKey: queryKeys.syncRuns.lists }); message.success("Đã bắt đầu lượt đồng bộ."); },
    onError: error => { const detail = syncRequestError(error); setTriggerError(detail); message.error(detail); },
  });
  const retry = useMutation({
    mutationFn: syncRunsApi.retry,
    onMutate: () => setTriggerError(undefined),
    onSuccess: result => { accept({ type: "sync-run", run: result.run }); void qc.invalidateQueries({ queryKey: queryKeys.syncRuns.lists }); message.success("Đã bắt đầu lượt thử lại phần lỗi."); },
    onError: error => { const detail = syncRequestError(error); setTriggerError(detail); message.error(detail); },
  });
  return { run, connected, initialized, lastSuccessfulRun: latestSuccessful, triggerError, start, retry,
    busy: isSyncActive(run) || start.isPending || retry.isPending };
}

type SyncRunsContextValue = ReturnType<typeof useSyncRunsController>;
const SyncRunsContext = createContext<SyncRunsContextValue | null>(null);
export function SyncRunsProvider({ children }: PropsWithChildren) {
  const value = useSyncRunsController();
  return createElement(SyncRunsContext.Provider, { value, children });
}
export function useSyncRuns() {
  const value = useContext(SyncRunsContext);
  if (!value) throw new Error("useSyncRuns must be used within SyncRunsProvider");
  return value;
}
export function useSyncRunList(params: SyncRunsParams, enabled = true) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: queryKeys.syncRuns.list(params),
    enabled,
    queryFn: async () => {
      const page = await syncRunsApi.list(params);
      // REST may have started before a live event. Reconcile against the latest
      // per-run snapshot instead of allowing that response to regress the table.
      return { ...page, data: page.data.map(snapshot => reduceSyncRun(
        qc.getQueryData<SyncRunView>(queryKeys.syncRuns.detail(snapshot.id)),
        { type: "sync-run", run: snapshot },
      )!) };
    },
    placeholderData: previous => params.retryOfRunId && previous?.data.some(item => item.retryOfRunId !== params.retryOfRunId) ? undefined : previous,
  });
}
export function useSyncRunDetail(id: string | null) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: queryKeys.syncRuns.detail(id ?? ""), enabled: !!id,
    queryFn: async () => {
      const snapshot = await syncRunsApi.detail(id!);
      const current = qc.getQueryData<SyncRunView>(queryKeys.syncRuns.detail(id!));
      const latest = reduceSyncRun(current, { type: "sync-run", run: snapshot })!;
      // retryPlan belongs to the fetched snapshot and is only acted on after a fresh fetch.
      return { ...latest, retryPlan: snapshot.retryPlan };
    },
  });
}
export function useSyncRunIssues(id: string | null, params: SyncIssuesParams) {
  return useQuery({ queryKey: queryKeys.syncRuns.issues(id ?? "", params), enabled: !!id, queryFn: () => syncRunsApi.issues(id!, params) });
}
