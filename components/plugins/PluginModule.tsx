"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Toast, type ToastProps } from "@/components/ui/molecules/toast";
import { LoadingRows } from "@/components/ui/organisms/resource-table";
import { describeError } from "@/lib/networking";
import { pageContext, type UiModule } from "@/lib/plugin-modules";
import { PLUGIN_PAGE_STYLE } from "@/lib/plugin-page-style";
import type { Cleanup, Mount, PageTenant } from "@/packages/plugin-ui";

export interface PluginModuleProps {
  module: UiModule;
  tenant: PageTenant | null;
}

type State = { status: "loading" | "ready" } | { status: "failed"; message: string };

/**
 * A page or tab of a plugin. Its code comes from Muxon and draws into a shadow root, so its styles
 * stay inside. When it fails, the message appears here and the rest of the console works on.
 */
export function PluginModule({ module, tenant }: PluginModuleProps) {
  const host = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<Pick<ToastProps, "variant" | "message"> | null>(null);
  // A new list of modules has new objects for the same page, which must not draw it again.
  const key = JSON.stringify([module, tenant]);

  useEffect(() => {
    const [current, openTenant]: [UiModule, PageTenant | null] = JSON.parse(key);
    const element = document.createElement("div");
    const root = element.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = PLUGIN_PAGE_STYLE;
    const body = document.createElement("div");
    root.append(style, body);
    host.current?.replaceChildren(element);

    let left = false;
    let cleanup: Cleanup | null = null;
    const end = () => {
      try {
        cleanup?.();
      } catch (error) {
        console.error(`The page ${current.id} of the plugin ${current.plugin} did not end:`, error);
      }
      cleanup = null;
      element.remove();
    };
    const start = async () => {
      setState({ status: "loading" });
      try {
        const code: { mount?: Mount } = await import(/* webpackIgnore: true */ current.moduleUrl);
        if (left) return;
        if (typeof code.mount !== "function") throw new Error("The page has no function “mount”.");
        const context = pageContext(current, {
          tenant: openTenant,
          navigate: (path) => router.push(path),
          notify: (variant, message) => setNotice({ variant, message }),
        });
        const result = await code.mount(body, context);
        if (typeof result === "function") cleanup = result;
        if (left) end();
        else setState({ status: "ready" });
      } catch (error) {
        console.error(`The page ${current.id} of the plugin ${current.plugin} failed:`, error);
        element.remove();
        if (!left) setState({ status: "failed", message: describeError(error) });
      }
    };
    void start();
    return () => {
      left = true;
      end();
    };
  }, [key, attempt, router]);

  return (
    <div>
      {state.status === "loading" && <LoadingRows what={module.displayName} />}
      {state.status === "failed" && (
        <LoadError
          what={`“${module.displayName}” of the plugin ${module.pluginName}`}
          message={state.message}
          onRetry={() => setAttempt((count) => count + 1)}
        />
      )}
      <div ref={host} data-plugin={module.plugin} hidden={state.status === "failed"} />
      <Toast
        isOpen={notice !== null}
        onClose={() => setNotice(null)}
        variant={notice?.variant}
        message={notice?.message ?? ""}
      />
    </div>
  );
}
