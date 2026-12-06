import type { SyncJob, SyncRunEvent, SyncRunView, SyncScope, SyncStepId } from "../api/sync-runs.api";

export const SYNC_JOBS: SyncJob[] = ["ratingPlans", "groupSims", "sims", "monthlyUsage"];
export const JOB_LABELS: Record<SyncJob, string> = { ratingPlans: "Gói cước", groupSims: "Nhóm thuê bao", sims: "SIM", monthlyUsage: "Dung lượng tháng" };
export const STEP_LABELS: Record<SyncStepId, string> = { ratingPlans: "Gói cước", groupSims: "Nhóm thuê bao", sims: "SIM", members: "Thành viên nhóm", masterUsage: "Dung lượng SIM chủ", simUsage: "Dung lượng SIM thường", finalize: "Cảnh báo và tổng hợp" };
export const RUN_LABELS = { queued: "Đang chờ", running: "Đang đồng bộ", completed: "Hoàn tất", partial: "Lỗi một phần", failed: "Thất bại", interrupted: "Bị gián đoạn" };
export const STEP_STATE_LABELS = { queued: "Đang chờ", running: "Đang xử lý", completed: "Hoàn tất", partial: "Lỗi một phần", failed: "Thất bại", skipped: "Bỏ qua" };
export const ISSUE_LABELS = { retrying: "Đang thử lại", recovered: "Đã phục hồi", failed: "Thất bại", blocked: "Bị chặn" };
export const RUN_COLORS = { queued: "default", running: "processing", completed: "success", partial: "warning", failed: "error", interrupted: "error" };
export const isSyncActive = (run?: SyncRunView | null) => run?.status === "running" || run?.status === "queued";

export function resolveSyncJobs(jobs: SyncJob[]): SyncJob[] {
  const planned = new Set(jobs);
  if (planned.has("monthlyUsage")) planned.add("sims");
  if (planned.has("sims")) planned.add("ratingPlans");
  return SYNC_JOBS.filter(job => planned.has(job));
}

export function createSyncInput(jobs: SyncJob[] = SYNC_JOBS, mode: "all" | "selected" = "all", identifiers: string[] = []) {
  if (!jobs.length) throw new Error("Chọn ít nhất một tác vụ.");
  const unique = [...new Set(identifiers.map(value => value.trim()).filter(Boolean))];
  if (mode === "selected" && !unique.length) throw new Error("Chọn ít nhất một SĐT hoặc IMSI.");
  if (mode === "selected" && unique.length > 100) throw new Error("Mỗi lượt hỗ trợ tối đa 100 định danh duy nhất.");
  return { jobs: resolveSyncJobs(jobs), scope: mode === "all" ? { mode } : { mode, identifiers: unique } };
}

export function parseSyncRunFrame(frame: string): SyncRunEvent | null {
  let name = "message";
  const data: string[] = [];
  for (const line of frame.split(/\r?\n/)) {
    if (line.startsWith("event:")) name = line.slice(6).trim();
    if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
  }
  if (name === "ping" || !data.length) return null;
  try {
    const event = JSON.parse(data.join("\n")) as SyncRunEvent;
    if (event.type !== "sync-run" && event.type !== "sync-issue") return null;
    if (event.run === null) return event.type === "sync-run" ? event : null;
    if (!event.run || typeof event.run.id !== "string" || !Number.isFinite(event.run.revision) || typeof event.run.createdAt !== "string") return null;
    if (event.type === "sync-issue" && (!event.issue || typeof event.issue.id !== "string")) return null;
    return event;
  } catch { return null; }
}

export function createSyncEventDecoder(onEvent: (event: SyncRunEvent) => void) {
  let buffer = "";
  return { push(chunk: string, done = false) {
    buffer += chunk;
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() ?? "";
    if (done && buffer.trim()) { frames.push(buffer); buffer = ""; }
    for (const frame of frames) {
      const event = parseSyncRunFrame(frame);
      if (event) onEvent(event);
    }
  } };
}

export function reduceSyncRun(current: SyncRunView | null | undefined, event: SyncRunEvent): SyncRunView | null {
  const next = event.run;
  if (!next) return current ?? null;
  if (current) {
    if (next.id === current.id && next.revision < current.revision) return current;
    if (next.id !== current.id && (next.createdAt < current.createdAt || (next.createdAt === current.createdAt && next.id < current.id))) return current;
  }
  const issues = new Map((current?.id === next.id ? current.issues : []).map(issue => [issue.id, issue]));
  for (const issue of next.issues) issues.set(issue.id, issue);
  if (event.type === "sync-issue") issues.set(event.issue.id, event.issue);
  const preview = [...issues.values()].slice(-100);
  if (!preview.length && !next.issues.length) return next;
  return { ...next, issues: preview };
}

export function getMonthlyUsage(usage?: { dataUsedMB?: number | null; totalData?: number | null } | null) {
  const used = usage?.dataUsedMB;
  const total = usage?.totalData;
  if (typeof used !== "number" || typeof total !== "number" || !Number.isFinite(used) || !Number.isFinite(total) || used < 0 || total < 0) return null;
  return { used, total, remaining: Math.round((total - used) * 100) / 100 };
}

export function formatSyncDate(value?: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(value));
}
export function formatLastSyncedAt(value?: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}
export function getSyncDateRange(from?: string, to?: string) {
  return { from: from ? new Date(`${from}T00:00:00+07:00`).toISOString() : undefined, to: to ? new Date(`${to}T23:59:59.999+07:00`).toISOString() : undefined };
}
export function scopeLabel(scope: SyncScope) {
  if (scope.mode === "all") return "Tất cả SIM";
  const count = scope.targetCount ?? scope.identifiers?.length ?? 0;
  return `${scope.mode === "retry" ? "Thử lại · " : ""}${count} định danh/SIM`;
}


/** Only the server's filtered message field may be shown in development. */
export function getSyncRequestError(status: number | undefined, detail: unknown, development = false): string {
  if (status === 409) return "Tài khoản đã có một lượt đồng bộ đang chạy. Hãy xem tiến trình hiện tại.";
  const fallback = "Không thể bắt đầu đồng bộ. Vui lòng thử lại.";
  if (!development) return fallback;
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  if (Array.isArray(detail) && detail.length && detail.every(item => typeof item === "string" && item.trim())) return detail.join("; ");
  return fallback;
}

export function formatSyncDuration(run: Pick<SyncRunView, "startedAt" | "finishedAt">) {
  if (!run.startedAt) return "—";
  if (!run.finishedAt) return "Đang chạy";
  const seconds = Math.max(0, Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000));
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)} giờ ${Math.floor((seconds % 3600) / 60)} phút`;
  return seconds >= 60 ? `${Math.floor(seconds / 60)} phút ${seconds % 60} giây` : `${seconds} giây`;
}
