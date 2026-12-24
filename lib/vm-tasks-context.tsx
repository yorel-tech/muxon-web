"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ApiError, apiGet } from "@/lib/api";
import { isJobActive, type Job } from "@/lib/jobs";

const POLL_INTERVAL_MS = 3_000;
/** The API updates the VM shortly after its task, at times after the task is reported as ended. */
const SECOND_LOOK_MS = 3_000;

/** A task the user started on a VM from this browser tab. */
interface StartedTask {
  jobId: string;
  jobType: string;
  vmId: string;
  vmName: string;
}

/** A started task that has ended, or that the API refused to start. */
export interface TaskResult extends StartedTask {
  outcome: "completed" | "failed" | "cancelled";
  errorMessage?: string;
}

interface TaskState {
  running: StartedTask[];
  /** Oldest first, until the banner is dismissed or disappears. */
  results: TaskResult[];
}

interface VmTasksContextType {
  results: TaskResult[];
  /** Follows a task until it ends, and then reports the result. */
  follow: (task: StartedTask) => void;
  /** Reports an action that never became a task. */
  reportRefused: (task: Omit<StartedTask, "jobId">, error: unknown) => void;
  dismiss: (jobId: string) => void;
  dismissAll: () => void;
}

const EMPTY: TaskState = { running: [], results: [] };
const VmTasksContext = createContext<VmTasksContextType | undefined>(undefined);

const storageKey = (tenantId: string) => `muxon:vm-tasks:${tenantId}`;

function readStored(tenantId: string): TaskState {
  try {
    const stored = sessionStorage.getItem(storageKey(tenantId));
    return stored ? (JSON.parse(stored) as TaskState) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function toResult(task: StartedTask, job: Job): TaskResult {
  const outcome =
    job.status === "COMPLETED" ? "completed" : job.status === "CANCELLED" ? "cancelled" : "failed";
  return { ...task, outcome, errorMessage: job.errorMessage || undefined };
}

/**
 * Follows the tasks that the user starts on the tenant's VMs, on whichever page of the portal they
 * are. The tasks are kept in the tab's session, so that a reload does not lose a result.
 */
export function VmTasksProvider({
  tenantId,
  children,
}: {
  tenantId: string | undefined;
  children: ReactNode;
}) {
  // The state names its tenant, so that a late answer never lands on another tenant's list.
  const [{ owner, tasks }, setState] = useState<{ owner?: string; tasks: TaskState }>({
    tasks: EMPTY,
  });

  useEffect(() => {
    setState({ owner: tenantId, tasks: tenantId ? readStored(tenantId) : EMPTY });
  }, [tenantId]);

  useEffect(() => {
    if (!owner) return;
    try {
      sessionStorage.setItem(storageKey(owner), JSON.stringify(tasks));
    } catch {
      // Without storage, results are only lost on a reload.
    }
  }, [owner, tasks]);

  const update = useCallback(
    (change: (tasks: TaskState) => TaskState) =>
      setState((state) =>
        state.owner === tenantId ? { owner: state.owner, tasks: change(state.tasks) } : state
      ),
    [tenantId]
  );

  const checkRunning = useCallback(
    async (running: StartedTask[]) => {
      await Promise.all(
        running.map(async (task) => {
          let result: TaskResult | null = null;
          try {
            const job = await apiGet<Job>(`/api/v1/tenants/${tenantId}/jobs/${task.jobId}`);
            if (isJobActive(job)) return;
            result = toResult(task, job);
          } catch (error) {
            // Try again later, unless the task cannot be found any more.
            if (!(error instanceof ApiError && error.status === 404)) return;
          }
          update((state) => {
            if (!state.running.some((other) => other.jobId === task.jobId)) return state;
            return {
              running: state.running.filter((other) => other.jobId !== task.jobId),
              results: result ? [...state.results, result] : state.results,
            };
          });
        })
      );
    },
    [tenantId, update]
  );

  const { running, results } = tasks;
  useEffect(() => {
    if (owner !== tenantId || running.length === 0) return;
    const timer = setInterval(() => void checkRunning(running), POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [owner, tenantId, running, checkRunning]);

  const value = useMemo<VmTasksContextType>(
    () => ({
      results,
      follow: (task) => update((state) => ({ ...state, running: [...state.running, task] })),
      reportRefused: (task, error) =>
        update((state) => ({
          ...state,
          results: [
            ...state.results,
            {
              ...task,
              jobId: `refused-${Date.now()}`,
              outcome: "failed",
              errorMessage: error instanceof Error ? error.message : "Unknown error",
            },
          ],
        })),
      dismiss: (jobId) =>
        update((state) => ({
          ...state,
          results: state.results.filter((result) => result.jobId !== jobId),
        })),
      dismissAll: () => update((state) => ({ ...state, results: [] })),
    }),
    [results, update]
  );

  return <VmTasksContext.Provider value={value}>{children}</VmTasksContext.Provider>;
}

export function useVmTasks(): VmTasksContextType {
  const context = useContext(VmTasksContext);
  if (!context) {
    throw new Error("useVmTasks must be used inside VmTasksProvider");
  }
  return context;
}

/** Calls `onEnd` each time a followed task ends, for pages that show what the task changed. */
export function useOnVmTaskEnd(onEnd: () => void) {
  const { results } = useVmTasks();
  const lastId = results[results.length - 1]?.jobId;
  const seen = useRef(lastId);

  useEffect(() => {
    if (lastId === seen.current) return;
    seen.current = lastId;
    if (!lastId) return;
    onEnd();
    const timer = setTimeout(onEnd, SECOND_LOOK_MS);
    return () => clearTimeout(timer);
  }, [lastId, onEnd]);
}
