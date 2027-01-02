"use client";

import { Ban, Info, TriangleAlert } from "lucide-react";
import type { RequestPreview } from "@/lib/showback";

/** What plugins say about a request before it is sent, and whether it would be refused. */
export function PluginNotes({
  preview,
  failed = false,
}: {
  preview: RequestPreview | null | undefined;
  failed?: boolean;
}) {
  if (failed) {
    return (
      <p role="status" className="mt-4 text-sm text-console-muted">
        Muxon could not check what would happen with this request. You can still send it.
      </p>
    );
  }
  if (!preview || (preview.outcome !== "REFUSED" && !preview.notes?.length)) return null;
  return (
    <div aria-live="polite" className="mt-4 space-y-2 text-sm">
      {preview.outcome === "REFUSED" && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-content dark:border-error-800 dark:bg-error-900/20"
        >
          <Ban size={18} className="mt-px shrink-0 text-error-600" aria-hidden />
          <div>
            <p className="font-medium">This would be refused</p>
            {preview.reasons.map((reason) => (
              <p key={reason}>{reason}</p>
            ))}
          </div>
        </div>
      )}
      {preview.notes?.map((note) => {
        const Icon = note.level === "WARNING" ? TriangleAlert : Info;
        return (
          <p key={`${note.label}:${note.text}`} className="flex items-start gap-2.5">
            <Icon
              size={18}
              className={`mt-px shrink-0 ${note.level === "WARNING" ? "text-warning-600" : "text-console-muted"}`}
              aria-hidden
            />
            <span>
              <span className="font-medium text-content">{note.label}:</span>{" "}
              <span className="text-content-secondary">{note.text}</span>
            </span>
          </p>
        );
      })}
    </div>
  );
}
