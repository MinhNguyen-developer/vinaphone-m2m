/** Public read/choice payloads only. Frozen intents and lookup context stay on the server. */
export interface AiQuerySummary {
  id: string;
  title: string;
  description: string;
  readAt: string;
  total: number;
  notices: string[];
  summary: { key: string; label: string; value: number | null; unit?: string }[];
}
export interface AiQueryPage extends AiQuerySummary {
  version: 1;
  columns: { key: string; label: string }[];
  rows: Record<string, string | number | null>[];
  page: number;
  pageSize: number;
}
export interface AiResolutionView {
  id: string;
  resource: "groups" | "sim_codes";
  requested: string;
  slot: string;
  candidates: { id: string; label: string; simCount: number }[];
  notices: string[];
  status: "pending" | "selected";
  selectedId?: string;
}
export interface AiResourceSelection {
  sourceMessageId: string;
  resolutionId: string;
  candidateId: string;
}
export interface AiMessageBody {
  requestId: string;
  content: string;
  importId?: string;
  selection?: AiResourceSelection;
}
export const isAiUuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

const invalid = (): never => {
  throw new Error("Kết quả trợ lý không hợp lệ. Hãy tải lại trạng thái.");
};
function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : invalid();
}
function text(value: unknown, max = 6000): string {
  return typeof value === "string" && value.length <= max ? value : invalid();
}
function list(value: unknown, max: number): unknown[] {
  return Array.isArray(value) && value.length <= max ? value : invalid();
}
function count(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value : invalid();
}
const uuid = (value: unknown): string => isAiUuid(value) ? value : invalid();
const notices = (value: unknown) => list(value, 64).map((v) => text(v));
function unique(values: string[]) {
  if (new Set(values).size !== values.length) invalid();
}
function numeric(value: unknown): number | null {
  return value === null || (
    typeof value === "number" && Number.isFinite(value) &&
    Math.abs(value) <= Number.MAX_SAFE_INTEGER
  ) ? value : invalid();
}
export function readAiQuerySummary(value: unknown): AiQuerySummary {
  const v = object(value), readAt = text(v.readAt, 64);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(readAt) || !Number.isFinite(Date.parse(readAt)))
    invalid();
  const summary = list(v.summary, 64).map((item) => {
    const s = object(item);
    return {
      key: text(s.key, 128), label: text(s.label, 512), value: numeric(s.value),
      ...(s.unit === undefined ? {} : { unit: text(s.unit, 64) }),
    };
  });
  unique(summary.map((s) => s.key));
  return {
    id: uuid(v.id), title: text(v.title, 512), description: text(v.description, 12000),
    readAt, total: count(v.total), notices: notices(v.notices), summary,
  };
}
export function validateAiQueryPageRequest(page: number, pageSize: number) {
  if (!Number.isInteger(page) || page < 1 || page > 100000 ||
    ![20, 50, 100].includes(pageSize)) invalid();
}
export function readAiQueryPage(
  value: unknown, resultId: string, page: number, pageSize: number,
): AiQueryPage {
  const v = object(value), summary = readAiQuerySummary(value);
  if (v.version !== 1 || summary.id !== resultId ||
    v.page !== page || v.pageSize !== pageSize) invalid();
  validateAiQueryPageRequest(page, pageSize);
  const columns = list(v.columns, 64).map((item) => {
    const c = object(item);
    return { key: text(c.key, 128), label: text(c.label, 512) };
  });
  if (!columns.length || columns.some((c) => !c.key)) invalid();
  unique(columns.map((c) => c.key));
  const rows = list(v.rows, Math.min(pageSize, summary.total)).map((item) => {
    const row = object(item);
    if (typeof row.id !== "string" || !row.id || row.id.length > 512 ||
      Object.keys(row).length > 65) invalid();
    for (const [key, cell] of Object.entries(row)) {
      if (cell !== null && typeof cell !== "string" && typeof cell !== "number")
        invalid();
      if (typeof cell === "string") text(cell);
      if (typeof cell === "number") numeric(cell);
      if (/^(phone|phoneNumber|imsi|internalImsi|id)$/i.test(key) &&
        cell !== null && typeof cell !== "string") invalid();
    }
    return { ...row } as AiQueryPage["rows"][number];
  });
  unique(rows.map((row) => String(row.id)));
  return { ...summary, version: 1, columns, rows, page, pageSize };
}
export function readAiResolution(value: unknown): AiResolutionView {
  const v = object(value);
  if (!['groups', 'sim_codes'].includes(String(v.resource)) ||
    !['pending', 'selected'].includes(String(v.status))) invalid();
  const candidates = list(v.candidates, 5).map((item) => {
    const c = object(item);
    return { id: uuid(c.id), label: text(c.label, 512), simCount: count(c.simCount) };
  });
  unique(candidates.map((c) => c.id));
  if (v.status === "selected"
    ? !candidates.some((c) => c.id === v.selectedId)
    : v.selectedId !== undefined) invalid();
  return {
    id: uuid(v.id), resource: v.resource as AiResolutionView["resource"],
    requested: text(v.requested, 512), slot: text(v.slot, 256), candidates,
    notices: notices(v.notices), status: v.status as AiResolutionView["status"],
    ...(v.selectedId === undefined ? {} : { selectedId: uuid(v.selectedId) }),
  };
}
export function readAiSelection(value: unknown): AiResourceSelection {
  const v = object(value);
  if (Object.keys(v).length !== 3 || Object.keys(v).some((key) =>
    !['sourceMessageId', 'resolutionId', 'candidateId'].includes(key))) invalid();
  return {
    sourceMessageId: uuid(v.sourceMessageId), resolutionId: uuid(v.resolutionId),
    candidateId: uuid(v.candidateId),
  };
}
