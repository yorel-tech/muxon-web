"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/atoms/card";
import { formatDuration, jobName } from "@/lib/jobs";
import type { VmTask } from "@/types/vm";

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <span className="tabular-nums">{formatDuration(Math.max(0, now - Date.parse(since)))}</span>
  );
}

/** Progress of the task a VM is busy with. */
export function CurrentTaskCard({ task }: { task: VmTask }) {
  const name = jobName(task.jobType);
  const isWaiting = task.status === "PENDING";
  // Most VM tasks report no percentage. Then the bar only shows that work is going on.
  const progress = task.progressPercentage > 0 ? task.progressPercentage : null;

  return (
    <Card className="mb-6">
      <div className="flex items-center justify-between gap-4 text-sm">
        <p role="status" className="flex min-w-0 items-center gap-2.5 text-content">
          <Loader2 size={18} className="shrink-0 animate-spin text-accent-ink" aria-hidden />
          <span className="font-semibold">{name}</span>
          <span className="truncate text-console-muted">
            {isWaiting ? "Waiting to start" : (task.currentStep ?? "In progress")}
          </span>
        </p>
        <span className="shrink-0 text-console-muted">
          {progress !== null && <span className="mr-3 tabular-nums">{progress}%</span>}
          <Elapsed since={task.startedAt ?? task.createdAt} />
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress ?? undefined}
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-sunken"
      >
        <div
          className={`h-full rounded-full bg-accent ${
            progress === null
              ? "w-1/3 animate-indeterminate motion-reduce:animate-none"
              : "transition-[width] duration-500"
          }`}
          style={progress === null ? undefined : { width: `${progress}%` }}
        />
      </div>
    </Card>
  );
}
