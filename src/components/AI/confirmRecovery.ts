import { aiApi, aiErrorMessage } from "../../api/ai.api";
import type { AiActionView } from "../../api/ai.api";

/** Recover ambiguous commits by reading the same durable action, never submitting again. */
export async function confirmWithRecovery(
  id: string,
  signal?: AbortSignal,
): Promise<{ action?: AiActionView; warning?: string; uncertain: boolean }> {
  try {
    return { action: await aiApi.confirmAction(id, signal), uncertain: false };
  } catch (error) {
    if (signal?.aborted) throw error;
    const warning = aiErrorMessage(error);
    try {
      return {
        action: await aiApi.getAction(id, 1, signal),
        warning,
        uncertain: false,
      };
    } catch {
      return { warning, uncertain: true };
    }
  }
}
