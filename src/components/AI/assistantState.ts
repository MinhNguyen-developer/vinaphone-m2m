import { readAiSelection } from "../../api/ai-query";
import type { AiMessageBody, AiResourceSelection } from "../../api/ai.api";
import type { AiActionView, AiMessageView } from "../../api/ai.api";

export function shouldPollConversation(
  messages: Pick<AiMessageView, "role" | "status" | "createdAt">[],
  now = Date.now(),
): boolean {
  return messages.some(
    (message) =>
      message.role === "user" &&
      message.status === "processing" &&
      now < Date.parse(message.createdAt) + 60_000,
  );
}

export function canApproveAction(
  action: Pick<AiActionView, "status" | "expiresAt">,
  now = Date.now(),
): boolean {
  return action.status === "pending" && Date.parse(action.expiresAt) > now;
}

export const AI_INVALIDATION_ROOTS = [
  "sims",
  "groups",
  "sim-codes",
  "group-sims",
  "dashboard",
  "alerts",
] as const;

export function actionsForMessage<T extends { id: string }>(
  message: { role: string; actionId?: string },
  actions: readonly T[],
): T[] {
  return message.role === "assistant" && message.actionId
    ? actions.filter((action) => action.id === message.actionId)
    : [];
}

export interface PendingAiRequest extends AiMessageBody {
  conversationId: string;
  canonicalRequestId?: string;
}
export function pendingAiRequest(
  conversationId: string,
  requestId: string,
  content: string,
  importId?: string,
  selection?: AiResourceSelection,
): PendingAiRequest {
  return {
    conversationId, requestId, content,
    ...(selection ? { selection: readAiSelection(selection) } : importId ? { importId } : {}),
  };
}
/** Strip UI reconciliation metadata while preserving the original transport body on retry. */
export function aiMessageBody(request: PendingAiRequest): AiMessageBody {
  return {
    requestId: request.requestId, content: request.content,
    ...(request.importId ? { importId: request.importId } : {}),
    ...(request.selection ? { selection: { ...request.selection } } : {}),
  };
}
export function matchesAiRequest(
  request: { requestId: string; canonicalRequestId?: string },
  message: { requestId: string },
) {
  return message.requestId === request.requestId ||
    message.requestId === request.canonicalRequestId;
}
