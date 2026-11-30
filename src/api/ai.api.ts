import axios from "axios";
import { readAiQueryPage, readAiQuerySummary, readAiResolution, validateAiQueryPageRequest } from "./ai-query";
import type { AiMessageBody, AiQueryPage, AiQuerySummary, AiResolutionView } from "./ai-query";
export type { AiMessageBody, AiQueryPage, AiQuerySummary, AiResolutionView, AiResourceSelection } from "./ai-query";
import { AiStreamError } from "./ai-stream";
import { apiClient } from "./client";
import type { SimExportColumn, SimExportRow } from "../utils/simExport";
import type { ImportMapping, ImportRow } from "../components/AI/simImport";

export interface AiPreview {
  title: string;
  description: string;
  columns: SimExportColumn[];
  rows: SimExportRow[];
  total: number;
  changes?: { field: string; before: string | null; after: string | null }[];
  notices?: string[];
}
export interface AiActionView {
  id: string;
  conversationId: string;
  operation: string;
  status:
    | "pending"
    | "succeeded"
    | "cancelled"
    | "expired"
    | "stale"
    | "failed";
  expiresAt: string;
  createdAt: string;
  preview: AiPreview;
  result?: { message: string; affected?: number };
  page: number;
  pageSize: number;
}
export interface AiMessageView {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "processing" | "completed" | "failed";
  requestId: string;
  createdAt: string;
  actionId?: string;
  queryResults?: AiQuerySummary[];
  resolution?: AiResolutionView;
  exportColumns?: SimExportColumn[];
  importId?: string;
  importName?: string;
  importTotal?: number;
}
export interface AiConversation {
  id: string;
  title: string;
  updatedAt: string;
  archivedAt: string | null;
  lastActivityAt: string;
}
export interface AiImportSummary {
  id: string;
  filename: string;
  sheet: string;
  rowCount: number;
  simCount: number;
  createdAt: string;
}
export interface AiImportInput {
  requestId: string;
  filename: string;
  sheet: string;
  mapping: ImportMapping;
  rows: ImportRow[];
}
export interface AiPage<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface AiConversationDetail {
  id: string;
  title: string;
  archivedAt: string | null;
  messages: AiMessageView[];
  total: number;
  page: number;
  pageSize: number;
  actions: AiActionView[];
}
export interface AiExportPayload {
  columns: SimExportColumn[];
  rows: SimExportRow[];
  total: number;
  exportedAt: string;
}
const actionPath = (id: string) => `/ai/actions/${encodeURIComponent(id)}`;
const conversationPath = (id: string) =>
  `/ai/conversations/${encodeURIComponent(id)}`;

export const aiApi = {
  async listConversations(
    page = 1,
    signal?: AbortSignal,
    archived = false,
  ): Promise<AiPage<AiConversation>> {
    return (
      await apiClient.get("/ai/conversations", {
        params: { page, pageSize: 20, archived },
        signal,
      })
    ).data;
  },
  async createConversation(signal?: AbortSignal): Promise<AiConversation> {
    return (await apiClient.post("/ai/conversations", {}, { signal })).data;
  },
  async getConversation(
    id: string,
    page = 1,
    signal?: AbortSignal,
  ): Promise<AiConversationDetail> {
    const detail: AiConversationDetail = (
      await apiClient.get(conversationPath(id), {
        params: { page, pageSize: 50 }, signal,
      })
    ).data;
    return { ...detail, messages: detail.messages.map((message) => {
      if (message.queryResults !== undefined && (!Array.isArray(message.queryResults) || message.queryResults.length > 8))
        throw new Error("Kết quả trợ lý không hợp lệ. Hãy tải lại trạng thái.");
      const queryResults = message.queryResults?.map(readAiQuerySummary);
      if (queryResults && new Set(queryResults.map((result) => result.id)).size !== queryResults.length)
        throw new Error("Kết quả trợ lý không hợp lệ. Hãy tải lại trạng thái.");
      return { ...message,
        ...(queryResults === undefined ? {} : { queryResults }),
        ...(message.resolution === undefined ? {} : { resolution: readAiResolution(message.resolution) }),
      };
    }) };
  },
  async getQueryResult(
    id: string, messageId: string, resultId: string,
    page = 1, pageSize = 20, signal?: AbortSignal,
  ): Promise<AiQueryPage> {
    validateAiQueryPageRequest(page, pageSize);
    const response = await apiClient.get(
      `${conversationPath(id)}/messages/${encodeURIComponent(messageId)}/results/${encodeURIComponent(resultId)}`,
      { params: { page, pageSize }, signal },
    );
    return readAiQueryPage(response.data, resultId, page, pageSize);
  },
  async sendMessage(
    id: string,
    body: AiMessageBody,
    signal?: AbortSignal,
  ): Promise<{ conversationId: string; requestId: string; status: string }> {
    return (
      await apiClient.post(`${conversationPath(id)}/messages`, body, {
        timeout: 60_000,
        signal,
      })
    ).data;
  },
  async archiveConversation(
    id: string,
    archived: boolean,
    signal?: AbortSignal,
  ): Promise<AiConversation> {
    return (
      await apiClient.patch(conversationPath(id), { archived }, { signal })
    ).data;
  },
  async deleteConversation(id: string, signal?: AbortSignal): Promise<void> {
    await apiClient.delete(conversationPath(id), { signal });
  },
  async listImports(
    id: string,
    page = 1,
    signal?: AbortSignal,
  ): Promise<AiPage<AiImportSummary>> {
    return (
      await apiClient.get(`${conversationPath(id)}/imports`, {
        params: { page, pageSize: 20 },
        signal,
      })
    ).data;
  },
  async createImport(
    id: string,
    body: AiImportInput,
    signal?: AbortSignal,
  ): Promise<AiImportSummary> {
    return (
      await apiClient.post(`${conversationPath(id)}/imports`, body, { signal })
    ).data;
  },
  async getAction(
    id: string,
    page = 1,
    signal?: AbortSignal,
  ): Promise<AiActionView> {
    return (
      await apiClient.get(actionPath(id), {
        params: { page, pageSize: 50 },
        signal,
      })
    ).data;
  },
  async confirmAction(id: string, signal?: AbortSignal): Promise<AiActionView> {
    return (await apiClient.post(`${actionPath(id)}/confirm`, {}, { signal }))
      .data;
  },
  async cancelAction(id: string, signal?: AbortSignal): Promise<AiActionView> {
    return (await apiClient.post(`${actionPath(id)}/cancel`, {}, { signal }))
      .data;
  },
  async exportAction(
    id: string,
    signal?: AbortSignal,
  ): Promise<AiExportPayload> {
    return (await apiClient.post(`${actionPath(id)}/export`, {}, { signal }))
      .data;
  },
};

export function aiErrorMessage(error: unknown): string {
  if (error instanceof AiStreamError) {
    if (error.status === 401 || error.status === 403)
      return "Phiên đăng nhập không còn quyền truy cập. Vui lòng đăng nhập lại.";
    if (error.status === 429)
      return "Hệ thống đang bận hoặc đã đạt giới hạn. Vui lòng thử lại sau.";
    if (error.status === 409)
      return "Đề xuất hoặc lượt xử lý đã thay đổi. Hãy xem trạng thái mới và tạo lại yêu cầu nếu cần.";
    return error.message;
  }
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 409)
      return "Đề xuất hoặc lượt xử lý đã thay đổi. Hãy xem trạng thái mới và tạo lại yêu cầu nếu cần.";
    if (status === 410)
      return "Đề xuất đã hết hạn. Vui lòng gửi yêu cầu để tạo bản xem trước mới.";
    if (status === 429)
      return "Hệ thống đang bận hoặc đã đạt giới hạn. Vui lòng thử lại sau.";
    if (status === 401 || status === 403)
      return "Phiên đăng nhập không còn quyền truy cập. Vui lòng đăng nhập lại.";
    if (error.code === "ECONNABORTED" || !error.response)
      return "Chưa nhận được phản hồi. Hãy tải lại trạng thái trước khi thử tiếp.";
    const message: unknown = error.response.data?.message;
    if (typeof message === "string") return message;
    if (
      Array.isArray(message) &&
      message.every((item) => typeof item === "string")
    )
      return message.join(". ");
  }
  return error instanceof Error
    ? error.message
    : "Không thể hoàn tất yêu cầu. Vui lòng thử lại.";
}
