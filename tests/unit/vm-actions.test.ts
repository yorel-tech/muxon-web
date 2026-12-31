import { describe, expect, it } from "vitest";
import { CLOSED_BY_BLUEPRINT, closedReason, describeClosed } from "@/lib/vm-actions";

describe("closed actions", () => {
  it("have a reason", () => {
    const vm = { restricted_actions: ["RESIZE" as const] };
    expect(closedReason(vm, "RESIZE")).toBe(CLOSED_BY_BLUEPRINT);
    expect(closedReason(vm, "DELETE")).toBeUndefined();
    expect(closedReason({}, "RESIZE")).toBeUndefined();
  });

  it("are named together", () => {
    expect(describeClosed({ restricted_actions: ["DELETE", "ISO"] })).toBe(
      "The blueprint of this VM does not allow: attach and eject ISOs; delete the VM."
    );
    expect(describeClosed({ restricted_actions: [] })).toBeNull();
    expect(describeClosed({ restricted_actions: null })).toBeNull();
  });
});
