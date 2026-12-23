"use client";

import { useEffect } from "react";

/** Runs `open` once when the page is reached with `?<param>=1`, then drops the parameter. */
export function useOpenFromQuery(param: string, open: () => void) {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get(param) !== "1") return;
    url.searchParams.delete(param);
    window.history.replaceState(window.history.state, "", url);
    open();
    // Only on arrival: later renders must not reopen a form the user closed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
