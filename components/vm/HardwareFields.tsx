import { Input } from "@/components/ui/atoms/input";
import { SelectField } from "@/components/ui/molecules/form-fields";
import { usableDevices, type TenantHardware } from "@/lib/placement";

/** The CPU type and the devices of a new VM, for tenants that can use any. */
export function HardwareFields({
  hardware,
  cpuType,
  onCpuTypeChange,
  devices,
  onDevicesChange,
  errors,
  disabled,
}: {
  hardware: TenantHardware | null;
  cpuType: string;
  onCpuTypeChange: (cpuType: string) => void;
  /** How many of each type. */
  devices: Record<string, number>;
  onDevicesChange: (devices: Record<string, number>) => void;
  errors: { cpuType?: string; devices?: string };
  disabled: boolean;
}) {
  const types = hardware?.cpuTypes ?? [];
  const usable = usableDevices(hardware);
  const usual = types.find(({ isDefault }) => isDefault);

  return (
    <>
      {types.length > 0 && (
        <div>
          <SelectField
            label="CPU type"
            value={cpuType}
            onChange={onCpuTypeChange}
            options={[
              { value: "", label: usual ? `Default (${usual.name})` : "Default" },
              ...types.map(({ name, description, available }) => ({
                value: name,
                label: `${name}${description ? `: ${description}` : ""}${available ? "" : " (no server has it)"}`,
                disabled: !available,
              })),
            ]}
            disabled={disabled}
          />
          <FieldProblem text={errors.cpuType} />
        </div>
      )}
      {usable.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="mb-1 text-sm font-medium text-content-secondary">Devices</legend>
          {usable.map(({ name, description, shared, limit, left, available }) => (
            <Input
              key={name}
              label={`${name}${description ? `: ${description}` : ""}${shared ? " (shared)" : ""}`}
              aria-label={name}
              type="number"
              min={0}
              max={left}
              value={devices[name] || ""}
              placeholder="0"
              onChange={(event) =>
                onDevicesChange({
                  ...devices,
                  [name]: Math.max(0, Math.min(left, parseInt(event.target.value, 10) || 0)),
                })
              }
              helperText={
                available
                  ? `${left} of ${limit} left for this tenant`
                  : "No server has one at the moment"
              }
              disabled={disabled || left === 0 || !available}
              fullWidth
            />
          ))}
          {usable.some(({ shared }) => shared) && (
            <p className="text-xs text-console-muted">
              A shared device is a part of a card that other VMs use as well.
            </p>
          )}
          <p className="text-xs text-console-muted">
            The VM keeps them until you remove them, also while it is stopped. It cannot be
            suspended.
          </p>
          <FieldProblem text={errors.devices} />
        </fieldset>
      )}
    </>
  );
}

/** Why Muxon refused what a field asks for. */
export function FieldProblem({ text }: { text: string | undefined }) {
  return text ? (
    <p role="alert" className="mt-1.5 text-sm text-error-600">
      {text}
    </p>
  ) : null;
}
