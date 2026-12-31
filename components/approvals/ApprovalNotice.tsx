"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Textarea } from "@/components/ui/atoms/textarea";
import { ONE_APPROVER, type ApprovalForecast } from "@/lib/approvals";

/** The note for the approver, which counts only while the form says that approval is needed. */
export function useApprovalNote(forecast: ApprovalForecast | null | undefined) {
  const [text, setText] = useState("");
  const isNeeded = Boolean(forecast?.needed);
  return { isNeeded, text, setText, note: (isNeeded && text.trim()) || undefined };
}

/** Says that a request will wait, why and for whom, and offers a note. */
export function ApprovalNotice({
  forecast,
  note,
  onNoteChange,
  disabled,
  hideNote = false,
}: {
  forecast: ApprovalForecast | null | undefined;
  note: string;
  onNoteChange: (note: string) => void;
  disabled?: boolean;
  /** For the steps of a wizard that are not the last one. */
  hideNote?: boolean;
}) {
  if (!forecast?.needed) return null;
  return (
    <div className="mt-4 space-y-3 rounded-lg border border-warning-200 bg-warning-50 px-4 py-3 text-sm dark:border-warning-800 dark:bg-warning-900/20">
      <div role="status" className="flex items-start gap-2.5 text-content">
        <ShieldCheck size={18} className="mt-px shrink-0 text-warning-600" aria-hidden />
        <div>
          <p className="font-medium">This needs approval</p>
          <p>Nothing changes until {ONE_APPROVER[forecast.approver ?? "TENANT"]} agrees.</p>
          <ul className="mt-1 list-disc pl-4">
            {forecast.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      </div>
      {!hideNote && (
        <Textarea
          label="Note for the approver (optional)"
          aria-label="Note for the approver (optional)"
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(event) => onNoteChange(event.target.value)}
          disabled={disabled}
          fullWidth
        />
      )}
    </div>
  );
}
