import { apiClient, getAccessToken } from "./client";
import { createSyncEventDecoder } from "../utils/syncRuns";

// Transport contract mirrors the server's sync-run.types.ts.
export type SyncJob = "ratingPlans" | "groupSims" | "sims" | "monthlyUsage";
export type SyncStepId = "ratingPlans" | "groupSims" | "sims" | "members" | "masterUsage" | "simUsage" | "finalize";
export type RunStatus = "queued" | "running" | "completed" | "partial" | "failed" | "interrupted";
export type StepState = "queued" | "running" | "completed" | "partial" | "failed" | "skipped";
export interface SyncScope { mode: "all" | "selected" | "retry"; identifiers?: string[]; sourceRunId?: string; targetCount?: number }
export interface StartSyncInput { jobs?: SyncJob[]; scope?: SyncScope }
export interface SyncTarget { kind: "sim" | "identifier" | "group" | "page" | "step"; key: string; identifiers?: string[]; msisdns?: string[]; groupId?: string; endpoint?: string; page?: number }
export interface SyncStepView { id: SyncStepId; title: string; state: StepState; processed: number; saved: number; failed: number; skipped: number; total: number | null; progress: string; startedAt: string | null; finishedAt: string | null }
export interface SyncIssueView { id: string; runId: string; stepId: SyncStepId; operation: string; target: SyncTarget; code: string; message: string; httpStatus: number | null; attempt: number; maxAttempts: number; status: "retrying" | "recovered" | "failed" | "blocked"; retryable: boolean; retryAt: string | null; firstOccurredAt: string; lastOccurredAt: string; resolvedAt: string | null }
export interface RetryPlan { canRetry: boolean; jobs: SyncJob[]; scope: SyncScope; targetCount: number; replaySteps: SyncStepId[]; reasons: string[]; month: string; blockedReasons: string[] }
export interface SyncRunView { id: string; source: "manual" | "cron" | "retry"; status: RunStatus; jobs: SyncJob[]; scope: SyncScope; month: string; steps: SyncStepView[]; progressPercent: number; revision: number; createdAt: string; startedAt: string | null; finishedAt: string | null; retryOfRunId: string | null; processed: number; saved: number; failed: number; skipped: number; issueCount: number; issues: SyncIssueView[]; retryPlan?: RetryPlan }
export type SyncRunEvent = { type: "sync-run"; run: SyncRunView | null } | { type: "sync-issue"; run: SyncRunView; issue: SyncIssueView };
export interface SyncPage<T> { data: T[]; total: number; page: number; pageSize: number }
export interface SyncRunsParams { page?: number; pageSize?: number; status?: RunStatus; source?: SyncRunView["source"]; job?: SyncJob; from?: string; to?: string; retryOfRunId?: string }
export interface SyncIssuesParams { page?: number; pageSize?: number; stepId?: SyncStepId; status?: SyncIssueView["status"] }
export interface StartSyncResponse { runId: string; run: SyncRunView }

async function subscribe(onEvent: (event: SyncRunEvent) => void, signal: AbortSignal) {
  const token = getAccessToken();
  const response = await fetch(apiClient.getUri({ url: "/sync/runs/events" }), {
    headers: { Accept: "text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    cache: "no-store", signal,
  });
  if (response.status === 401) {
    localStorage.removeItem("vinaphone-auth");
    window.location.href = "/login";
    throw new Error("Phiên đăng nhập đã hết hạn.");
  }
  if (!response.ok || !response.body) throw new Error("Không thể kết nối tiến trình đồng bộ.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const events = createSyncEventDecoder(onEvent);
  try {
    while (true) {
      const { done, value } = await reader.read();
      events.push(done ? decoder.decode() : decoder.decode(value, { stream: true }), done);
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
}

export const syncRunsApi = {
  subscribe,
  list: (params: SyncRunsParams = {}) => apiClient.get<SyncPage<SyncRunView>>("/sync/runs", { params }).then(r => r.data),
  detail: (id: string) => apiClient.get<SyncRunView>(`/sync/runs/${encodeURIComponent(id)}`).then(r => r.data),
  issues: (id: string, params: SyncIssuesParams = {}) => apiClient.get<SyncPage<SyncIssueView>>(`/sync/runs/${encodeURIComponent(id)}/issues`, { params }).then(r => r.data),
  start: (input: StartSyncInput = {}) => apiClient.post<StartSyncResponse>("/sync/runs", input).then(r => r.data),
  retry: (id: string) => apiClient.post<StartSyncResponse>(`/sync/runs/${encodeURIComponent(id)}/retry`).then(r => r.data),
};
