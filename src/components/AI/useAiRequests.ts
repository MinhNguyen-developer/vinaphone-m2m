import { useEffect, useRef } from "react";
import { useAuthStore } from "../../store/useAuthStore";

/** Abort writes on unmount; checking auth also closes the render/effect cleanup gap. */
export function useAiRequests() {
  const identity = useRef({
    token: useAuthStore.getState().token,
    username: useAuthStore.getState().username,
  });
  const active = useRef(true);
  const controllers = useRef(new Set<AbortController>());
  useEffect(() => {
    active.current = true;
    const pending = controllers.current;
    return () => {
      active.current = false;
      pending.forEach((controller) => controller.abort());
      pending.clear();
    };
  }, []);
  return () => {
    const controller = new AbortController();
    controllers.current.add(controller);
    return {
      signal: controller.signal,
      current: () => {
        const auth = useAuthStore.getState();
        return (
          active.current &&
          !controller.signal.aborted &&
          auth.token === identity.current.token &&
          auth.username === identity.current.username
        );
      },
      finish: () => controllers.current.delete(controller),
    };
  };
}
