"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/atoms/button";
import { Maximize2, Minimize2 } from "lucide-react";

export type VmConsoleProtocol = "VNC" | "SPICE" | "SERIAL";

export interface VmConsoleProps {
  wsUrl: string;
  /** RFB / remote password from API (one-time session). */
  remotePassword?: string | null;
  consoleType: VmConsoleProtocol;
  onDisconnect?: () => void;
  /** Extra classes on the outer wrapper (e.g. flex-1 for standalone page). */
  className?: string;
  /** Classes for the iframe (height, flex, etc.). */
  iframeClassName?: string;
  /** Where to put the fullscreen button, such as a dialog header. Defaults to above the console. */
  toolbarTarget?: HTMLElement | null;
}

/**
 * VNC is rendered via `public/vm-console.html`, which loads noVNC from `/novnc/` on this app (copied from
 * node_modules by `scripts/copy-novnc.mjs`), so the console needs no internet access. SPICE/SERIAL are not
 * supported in-browser here.
 */
export function VmConsole({
  wsUrl,
  remotePassword,
  consoleType,
  onDisconnect,
  className = "",
  iframeClassName = "w-full min-h-[480px] rounded-lg border border-gray-700 bg-black",
  toolbarTarget,
}: VmConsoleProps) {
  const fullscreenRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const notifyIframeLayout = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const send = () => win.postMessage({ type: "muxon-console-layout" }, window.location.origin);
    send();
    window.setTimeout(send, 120);
  }, []);

  useEffect(() => {
    const onChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      queueMicrotask(() => notifyIframeLayout());
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [notifyIframeLayout]);

  const toggleFullscreen = useCallback(async () => {
    const el = fullscreenRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
      notifyIframeLayout();
    } catch (e) {
      console.warn("[VmConsole] fullscreen request failed", e);
    }
  }, [notifyIframeLayout]);

  if (consoleType === "SPICE") {
    return (
      <div className="rounded-lg bg-gray-900 text-gray-200 p-6 text-sm">
        SPICE console is not yet supported in the browser. Use a SPICE client against the provider,
        or switch the VM to VNC.
      </div>
    );
  }

  if (consoleType === "SERIAL") {
    return (
      <div className="rounded-lg bg-gray-900 text-gray-200 p-6 text-sm">
        Serial console is not available in this view.
      </div>
    );
  }

  const src = `/vm-console.html?ws=${encodeURIComponent(wsUrl)}&pwd=${encodeURIComponent(remotePassword ?? "")}`;

  const toolbar = (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => void toggleFullscreen()}
        leftIcon={
          isFullscreen ? (
            <Minimize2 className="h-4 w-4" aria-hidden />
          ) : (
            <Maximize2 className="h-4 w-4" aria-hidden />
          )
        }
      >
        {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
      </Button>
      {onDisconnect && (
        <Button type="button" variant="secondary" size="sm" onClick={() => onDisconnect()}>
          Close
        </Button>
      )}
    </>
  );

  return (
    <div className={`flex flex-col gap-2 min-h-0 ${className}`.trim()}>
      <div
        ref={fullscreenRef}
        className="flex flex-col gap-2 min-h-0 flex-1 rounded-lg bg-app p-2 -m-2 data-[fullscreen=true]:bg-black data-[fullscreen=true]:p-2"
        data-fullscreen={isFullscreen ? "true" : "false"}
      >
        {toolbarTarget && !isFullscreen ? (
          createPortal(toolbar, toolbarTarget)
        ) : (
          <div className="flex justify-end gap-2 shrink-0">{toolbar}</div>
        )}
        <div className="flex flex-col min-h-0 flex-1 bg-black rounded-lg overflow-hidden">
          <iframe
            ref={iframeRef}
            title="VM console"
            className={isFullscreen ? "flex-1 min-h-0 w-full bg-black" : iframeClassName}
            src={src}
            allow="fullscreen"
            onLoad={() => notifyIframeLayout()}
          />
        </div>
      </div>
      {!isFullscreen && (
        <p className="text-xs text-gray-500 dark:text-gray-400 shrink-0">
          Console loads noVNC in an isolated page. Ensure this origin is allowed by the
          console-proxy service.
        </p>
      )}
    </div>
  );
}
