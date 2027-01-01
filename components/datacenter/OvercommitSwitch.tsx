import { Checkbox } from "@/components/ui/atoms/checkbox";
import { OVERCOMMIT_HINT } from "@/lib/capacity";

/** Whether the VMs of a server may have more memory together than it has. */
export function OvercommitSwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Checkbox
      label="Allow memory overcommit"
      helperText={OVERCOMMIT_HINT}
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}
