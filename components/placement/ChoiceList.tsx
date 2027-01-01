import { Checkbox } from "@/components/ui/atoms/checkbox";

/** Any number of a few choices. */
export function ChoiceList({
  label,
  options,
  value,
  onChange,
  empty,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
  /** Said when there is nothing to choose. Without it, the list is left out then. */
  empty?: string;
}) {
  if (options.length === 0 && !empty) return null;
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-content-secondary">{label}</legend>
      {options.length === 0 && <p className="text-sm text-console-muted">{empty}</p>}
      <div className="flex max-h-40 flex-wrap gap-x-5 gap-y-2 overflow-y-auto">
        {options.map((option) => (
          <Checkbox
            key={option.value}
            size="sm"
            label={option.label}
            checked={value.includes(option.value)}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? [...value, option.value]
                  : value.filter((other) => other !== option.value)
              )
            }
          />
        ))}
      </div>
    </fieldset>
  );
}
