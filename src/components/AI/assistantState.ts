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
