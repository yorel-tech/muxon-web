import { useEffect } from "react";

const BUSY_INTERVAL_MS = 3_000;
const IDLE_INTERVAL_MS = 20_000;

/**
 * Calls `load` again and again while the page is visible: often while work is in progress, and now
 * and then otherwise, to notice work that someone else started.
 */
export function usePoll(load: () => void, isBusy: boolean) {
  useEffect(() => {
    const timer = setInterval(
      () => {
        if (!document.hidden) load();
      },
      isBusy ? BUSY_INTERVAL_MS : IDLE_INTERVAL_MS
    );
    return () => clearInterval(timer);
  }, [load, isBusy]);
}
