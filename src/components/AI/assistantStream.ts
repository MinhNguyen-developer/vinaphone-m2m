import type { AiActivity, AiStreamEvent } from "../../api/ai-stream";

export interface AssistantStream {
  conversationId: string;
  requestId: string;
  content: string;
  canonicalRequestId?: string;
  createdAt: string;
  text: string;
  debug: boolean;
  accepted: boolean;
  activities: AiActivity[];
  terminal?: "processing" | "completed" | "failed";
  interrupted: boolean;
}
export function startAssistantStream(
  conversationId: string,
  requestId: string,
  content: string,
): AssistantStream {
  return {
    conversationId,
    requestId,
    content,
    createdAt: new Date().toISOString(),
    text: "",
    debug: false,
    accepted: false,
    activities: [],
    interrupted: false,
  };
}
export function reduceAssistantStream(
  state: AssistantStream,
  event: AiStreamEvent,
): AssistantStream {
  if (
    event.conversationId !== state.conversationId ||
    event.requestId !== state.requestId
  )
    return state;
  switch (event.type) {
    case "ready":
      return {
        ...state,
        debug: event.debug,
        activities: event.debug ? state.activities : [],
      };
    case "accepted":
      return { ...state, accepted: true };
    case "text":
      return { ...state, text: (state.text + event.text).slice(0, 6000) };
    case "reset":
      return { ...state, text: "" };
    case "result":
      return {
        ...state, terminal: event.status,
        ...(event.canonicalRequestId ? { canonicalRequestId: event.canonicalRequestId } : {}),
      };
    case "error":
      return { ...state, text: "", interrupted: true };
    case "activity": {
      if (!state.debug) return state;
      const index = state.activities.findIndex((row) => row.id === event.id);
      if (event.phase === "end" && index < 0) return state;
      const activities = [...state.activities];
      if (index < 0) activities.push(event);
      else activities[index] = event;
      return { ...state, activities: activities.slice(-32) };
    }
  }
}
