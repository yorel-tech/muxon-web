import type { Vm } from "@/types/vm";

/** Says that the guest does not have the address that belongs to its network card. */
export function MissingAddressNotice({ vm, className = "" }: { vm: Vm; className?: string }) {
  const missing = vm.missing_ip_addresses ?? [];
  if (missing.length === 0) return null;
  const reported = vm.ip_addresses ?? [];
  return (
    <p
      role="alert"
      className={`rounded-lg bg-warning-50 px-3 py-2 text-sm text-warning-700 ${className}`}
    >
      {reported.length > 0
        ? `The system reports ${reported.join(", ")}, but this VM should have ${missing.join(", ")}.`
        : `The system did not report an address. This VM should have ${missing.join(", ")}.`}{" "}
      Set the address in the system if it is not there. Floating IPs and load balancers send their
      traffic to it. This notice goes away once the guest agent reports the address.
    </p>
  );
}
