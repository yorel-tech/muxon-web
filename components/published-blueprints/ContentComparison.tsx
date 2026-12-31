import { describeActions, describeForm, diffLines, EMPTY_FORM } from "@/lib/published-blueprints";
import { cn } from "@/lib/utils";
import type { BlueprintContent } from "@/types/published-blueprint";

const MARKS = { same: " ", added: "+", removed: "-", gap: " " } as const;
const EMPTY: BlueprintContent = { definition: "", form: EMPTY_FORM, allowedActions: [] };

/** What differs between a version and the draft. Without a version, everything is new. */
export function ContentComparison({
  before,
  after,
}: {
  before: BlueprintContent | null;
  after: BlueprintContent;
}) {
  const old = before ?? EMPTY;
  const parts = [
    { title: "Definition", lines: diffLines(old.definition, after.definition) },
    { title: "Form", lines: diffLines(describeForm(old.form), describeForm(after.form)) },
    {
      title: "Allowed later actions",
      lines: diffLines(describeActions(old), describeActions(after)),
    },
  ].filter(({ lines }) => lines.length > 0);

  if (parts.length === 0) {
    return <p className="text-sm text-content">There is no difference.</p>;
  }
  return (
    <div className="space-y-4">
      {parts.map(({ title, lines }) => (
        <section key={title} aria-label={title}>
          <h3 className="mb-1.5 text-sm font-medium text-content-secondary">{title}</h3>
          <pre className="max-h-96 overflow-auto rounded-lg border border-panel py-2 font-mono text-xs text-content">
            {lines.map(({ kind, text }, index) => (
              <div
                key={index}
                className={cn("px-3", {
                  "bg-success-50 text-success-700": kind === "added",
                  "bg-error-50 text-error-700": kind === "removed",
                  "text-console-muted": kind === "gap",
                })}
              >
                {MARKS[kind]} {text}
              </div>
            ))}
          </pre>
        </section>
      ))}
    </div>
  );
}
