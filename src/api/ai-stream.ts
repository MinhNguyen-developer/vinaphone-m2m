import { apiClient, getAccessToken } from "./client";
import { isAiUuid } from "./ai-query";
import type { AiMessageBody } from "./ai-query";

export interface AiActivity {
  id: string;
  name:
    | "model" | "search_resources" | "query_statistics"
    | "prepare_action" | "export_columns";
  phase: "start" | "end";
  label: string;
  status?: "succeeded" | "failed";
  elapsedMs?: number;
  count?: number;
}
type Event =
  | { type: "ready"; debug: boolean }
  | { type: "accepted" | "reset" }
  | { type: "text"; text: string }
  | ({ type: "activity" } & AiActivity)
  | {
      type: "result";
      status: "processing" | "completed" | "failed";
      canonicalRequestId?: string;
    }
  | { type: "error"; status: number; message: string };
export type AiStreamEvent = Event & {
  conversationId: string;
  requestId: string;
};
type TurnStatus = "processing" | "completed" | "failed";

export class AiStreamError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}
const interrupted = () =>
  new AiStreamError(
    "Kết nối phản hồi bị gián đoạn. Đang tải lại trạng thái đã lưu; không tự gửi lại yêu cầu.",
  );
function parseEvent(
  data: string,
  conversationId: string,
  requestId: string,
): AiStreamEvent {
  const value: unknown = JSON.parse(data);
  const invalid = () =>
    new AiStreamError("Phản hồi trợ lý không hợp lệ. Hãy tải lại trạng thái.");
  if (!value || typeof value !== "object") throw invalid();
  const v = value as Record<string, unknown>;
  if (v.conversationId !== conversationId || v.requestId !== requestId)
    throw invalid();
  if (v.canonicalRequestId !== undefined && v.type !== "result") throw invalid();
  const bounded = (s: unknown, max: number) =>
    typeof s === "string" && s.length <= max;
  let valid = false;
  switch (v.type) {
    case "ready":
      valid = typeof v.debug === "boolean";
      break;
    case "accepted":
    case "reset":
      valid = true;
      break;
    case "text":
      valid = bounded(v.text, 6000);
      break;
    case "result":
      valid =
        ["processing", "completed", "failed"].includes(String(v.status)) &&
        (v.canonicalRequestId === undefined || isAiUuid(v.canonicalRequestId));
      break;
    case "error":
      valid =
        Number.isInteger(v.status) &&
        Number(v.status) >= 400 &&
        Number(v.status) <= 599 &&
        bounded(v.message, 1000);
      break;
    case "activity":
      valid =
        bounded(v.id, 64) &&
        bounded(v.label, 512) &&
        [
          "model",
          "search_resources",
          "query_statistics",
          "prepare_action",
          "export_columns",
        ].includes(String(v.name)) &&
        ["start", "end"].includes(String(v.phase)) &&
        (v.status === undefined ||
          v.status === "succeeded" ||
          v.status === "failed") &&
        (v.elapsedMs === undefined ||
          (typeof v.elapsedMs === "number" &&
            Number.isFinite(v.elapsedMs) &&
            v.elapsedMs >= 0)) &&
        (v.count === undefined ||
          (Number.isSafeInteger(v.count) && Number(v.count) >= 0));
      break;
  }
  if (!valid) throw invalid();
  return value as AiStreamEvent;
}

/** SSE frames may split inside UTF-8 characters, CRLF or JSON. EOF is not completion. */
export async function readAiTurnStream(
  body: ReadableStream<Uint8Array>,
  conversationId: string,
  requestId: string,
  onEvent: (event: AiStreamEvent) => void,
): Promise<TurnStatus> {
  const reader = body.getReader(),
    decoder = new TextDecoder("utf-8", { fatal: true }),
    encoder = new TextEncoder();
  let buffer = "";
  const checkSize = (frame: string) => {
    if (encoder.encode(frame).byteLength > 65536)
      throw new AiStreamError(
        "Phản hồi trợ lý vượt giới hạn. Hãy tải lại trạng thái.",
      );
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done
        ? decoder.decode()
        : decoder.decode(value, { stream: true });
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const frame = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        checkSize(frame);
        let name = "message";
        const data: string[] = [];
        for (const line of frame.split(/\r?\n/)) {
          if (line.startsWith("event:")) name = line.slice(6).trim();
          if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
        }
        if (name !== "turn" || !data.length) continue;
        const event = parseEvent(data.join("\n"), conversationId, requestId);
        onEvent(event);
        if (event.type === "error")
          throw new AiStreamError(event.message, event.status);
        if (event.type === "result") return event.status;
      }
      checkSize(buffer);
      if (done) throw interrupted();
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function streamAiMessage(
  id: string,
  body: AiMessageBody,
  onEvent: (event: AiStreamEvent) => void,
  signal: AbortSignal,
): Promise<TurnStatus> {
  const token = getAccessToken(),
    controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  const timer = setTimeout(() => controller.abort(interrupted()), 65000);
  try {
    const response = await fetch(
      apiClient.getUri({
        url: `/ai/conversations/${encodeURIComponent(id)}/messages/stream`,
      }),
      {
        method: "POST",
        headers: {
          Accept: "text/event-stream",
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: controller.signal,
      },
    );
    if (response.status === 401 && getAccessToken() === token) {
      localStorage.removeItem("vinaphone-auth");
      window.location.href = "/login";
    }
    if (!response.ok)
      throw new AiStreamError(
        "Không thể mở kết nối trợ lý. Hãy tải lại trạng thái trước khi thử tiếp.",
        response.status,
      );
    if (
      !response.body ||
      !response.headers.get("content-type")?.includes("text/event-stream")
    )
      throw interrupted();
    return await readAiTurnStream(response.body, id, body.requestId, onEvent);
  } catch (cause) {
    if (controller.signal.aborted) throw controller.signal.reason;
    if (cause instanceof AiStreamError) throw cause;
    throw interrupted();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}
