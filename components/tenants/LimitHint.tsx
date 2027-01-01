/** What is left in the datacenter, or what a limit leads to. */
export function LimitHint({
  hint,
}: {
  hint: { text: string; isWarning: boolean } | null | undefined;
}) {
  return hint ? (
    <p
      role={hint.isWarning ? "status" : undefined}
      className={`mt-1 text-xs ${hint.isWarning ? "text-warning-700" : "text-console-muted"}`}
    >
      {hint.text}
    </p>
  ) : null;
}
