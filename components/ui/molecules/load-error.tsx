import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";

export interface LoadErrorProps {
  /** What could not be loaded, e.g. "users". */
  what: string;
  message?: string | null;
  onRetry?: () => void;
}

/** Shown when a request fails, so that a failure never looks like an empty list. */
export function LoadError({ what, message, onRetry }: LoadErrorProps) {
  return (
    <div role="alert" className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      <AlertTriangle className="h-8 w-8 text-error-600" aria-hidden />
      <p className="font-medium text-content">Couldn&apos;t load {what}</p>
      {message && <p className="max-w-xl break-words text-sm text-console-muted">{message}</p>}
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-2">
          Try again
        </Button>
      )}
    </div>
  );
}
