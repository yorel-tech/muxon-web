"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, ChevronRight, CircleSlash, X, XCircle } from "lucide-react";
import { jobName } from "@/lib/jobs";
import { cn } from "@/lib/utils";
import { useVmTasks, type TaskResult } from "@/lib/vm-tasks-context";

const OUTCOMES: Record<
  TaskResult["outcome"],
  { icon: typeof CheckCircle2; text: string; style: string }
> = {
  completed: {
    icon: CheckCircle2,
    text: "completed",
    style: "border-success-200 bg-success-50 text-success-700",
  },
  failed: {
    icon: XCircle,
    text: "failed",
    style: "border-error-200 bg-error-50 text-error-700",
  },
  cancelled: {
    icon: CircleSlash,
    text: "was cancelled",
    style: "border-warning-200 bg-warning-50 text-warning-700",
  },
};

const ICON_BUTTON =
  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-black/5 disabled:pointer-events-none disabled:opacity-40 dark:hover:bg-white/10";

const SHOWN_FOR_MS = 10_000;
const CHECK_INTERVAL_MS = 250;

/** Says how the user's latest VM tasks ended, and disappears by itself. */
export function TaskResultBanner() {
  const { results } = useVmTasks();
  return results.length > 0 ? <Results /> : null;
}

/** One result at a time, with arrows when there are several. */
function Results() {
  const { results, dismiss, dismissAll } = useVmTasks();
  /** Task the user went to with the arrows. Without one, the latest is shown. */
  const [chosenId, setChosenId] = useState<string | null>(null);
  const bannerRef = useRef<HTMLDivElement>(null);

  // The time starts again with each new result or move, and while the user cannot see the banner,
  // points at it or is in it with the keyboard.
  useEffect(() => {
    let hideAt = Date.now() + SHOWN_FOR_MS;
    const timer = setInterval(() => {
      const banner = bannerRef.current;
      if (document.hidden || banner?.matches(":hover") || banner?.querySelector(":focus-visible")) {
        hideAt = Date.now() + SHOWN_FOR_MS;
      } else if (Date.now() >= hideAt) {
        dismissAll();
      }
    }, CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [results, chosenId, dismissAll]);

  const chosenIndex = results.findIndex((result) => result.jobId === chosenId);
  const index = chosenIndex >= 0 ? chosenIndex : results.length - 1;
  const result = results[index];
  const { icon: Icon, text, style } = OUTCOMES[result.outcome];
  const hasSeveral = results.length > 1;

  // On the latest one, the banner moves on to each new result.
  const show = (next: number) =>
    setChosenId(next >= results.length - 1 ? null : results[next].jobId);

  const handleDismiss = () => {
    const next = results.filter((other) => other !== result);
    setChosenId(index >= next.length - 1 ? null : next[index].jobId);
    dismiss(result.jobId);
  };

  return (
    <div
      ref={bannerRef}
      role="region"
      aria-label="Task results"
      className={cn("flex h-full items-center gap-2 border-b px-3 text-sm", style)}
    >
      {hasSeveral && (
        <button
          type="button"
          aria-label="Previous task result"
          className={ICON_BUTTON}
          disabled={index === 0}
          onClick={() => show(index - 1)}
        >
          <ChevronLeft size={18} aria-hidden />
        </button>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-2.5 px-2">
        <Icon size={18} className="shrink-0" aria-hidden />
        <p
          role={result.outcome === "failed" ? "alert" : "status"}
          className="min-w-0 truncate"
          title={result.errorMessage}
        >
          <span className="font-semibold">
            {jobName(result.jobType)} {text}
          </span>{" "}
          on {result.vmName}
          {result.errorMessage && `: ${result.errorMessage}`}
        </p>
        <Link
          href={`/tenant/vms/${result.vmId}`}
          className="shrink-0 font-medium underline underline-offset-2"
        >
          View VM
        </Link>
      </div>
      {hasSeveral && (
        <>
          <span className="shrink-0 tabular-nums">
            {index + 1} of {results.length}
          </span>
          <button
            type="button"
            className="h-8 shrink-0 rounded-lg px-2 font-medium hover:bg-black/5 dark:hover:bg-white/10"
            onClick={dismissAll}
          >
            Dismiss all
          </button>
        </>
      )}
      <button type="button" aria-label="Dismiss" className={ICON_BUTTON} onClick={handleDismiss}>
        <X size={16} aria-hidden />
      </button>
      {hasSeveral && (
        <button
          type="button"
          aria-label="Next task result"
          className={ICON_BUTTON}
          disabled={index === results.length - 1}
          onClick={() => show(index + 1)}
        >
          <ChevronRight size={18} aria-hidden />
        </button>
      )}
    </div>
  );
}
