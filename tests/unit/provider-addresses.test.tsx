import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProviderAddresses } from "@/components/ProviderAddresses";
import type { Provider } from "@/types/provider";

const render = (canEdit: boolean, additionalEndpoints?: Provider["additionalEndpoints"]) =>
  renderToStaticMarkup(
    <ProviderAddresses
      provider={
        { id: "1", type: "PROXMOX", endpoint: "https://pve1:8006", additionalEndpoints } as Provider
      }
      canEdit={canEdit}
      onSaved={() => {}}
    />
  );

const pve2 = [{ endpoint: "https://pve2:8006" }];

describe("ProviderAddresses", () => {
  it("shows the first address when there are no others", () => {
    const html = render(true);
    expect(html).toContain("https://pve1:8006");
    expect(html).not.toContain("Remove ");
  });

  it("lets only the further addresses be removed", () => {
    const html = render(true, pve2);
    expect(html).toContain('aria-label="Remove https://pve2:8006"');
    expect(html).not.toContain('aria-label="Remove https://pve1:8006"');
  });

  it("offers no changes to those who may only look", () => {
    const html = render(false, pve2);
    expect(html).toContain("https://pve2:8006");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<form");
  });
});
