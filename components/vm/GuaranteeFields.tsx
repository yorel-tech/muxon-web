import { TextField } from "@/components/ui/molecules/form-fields";
import { formatAmount, type GrantGuarantee } from "@/lib/capacity";

/** The own guarantee of a VM, as typed. Empty for the share of its tenant. */
export interface GuaranteeText {
  cpus: string;
  memoryMb: string;
}

const NO_TEXT: GuaranteeText = { cpus: "", memoryMb: "" };

/** What a VM always gets, for tenants with a guaranteed share. */
export function GuaranteeFields({
  share,
  size,
  value = NO_TEXT,
  onChange,
  disabled,
}: {
  share: Pick<GrantGuarantee, "cpuPercent" | "memoryPercent">;
  size: { cpus: number; memoryMb: number };
  value?: GuaranteeText;
  onChange: (value: GuaranteeText) => void;
  disabled?: boolean;
}) {
  const hint = (percent: number, amount: string) =>
    `Empty for the ${percent}% that the tenant has guaranteed, which is ${amount}.`;
  return (
    <>
      <TextField
        label="Guaranteed CPUs (optional)"
        value={value.cpus}
        onChange={(cpus) => onChange({ ...value, cpus })}
        helperText={hint(
          share.cpuPercent,
          formatAmount("cpu", (size.cpus * share.cpuPercent) / 100)
        )}
        disabled={disabled}
      />
      <TextField
        label="Guaranteed memory (MB, optional)"
        value={value.memoryMb}
        onChange={(memoryMb) => onChange({ ...value, memoryMb })}
        helperText={hint(
          share.memoryPercent,
          formatAmount("memory", (size.memoryMb * share.memoryPercent) / 100)
        )}
        disabled={disabled}
      />
    </>
  );
}
