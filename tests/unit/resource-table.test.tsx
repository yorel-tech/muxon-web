import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ResourceTable } from "@/components/ui/organisms/resource-table";

const render = (loaded: { data?: { id: string; name: string }[]; error?: Error }) =>
  renderToStaticMarkup(
    <ResourceTable
      what="subnets"
      filterPlaceholder="Search by name"
      loaded={{ data: null, error: null, reload: async () => {}, ...loaded } as never}
      columns={[{ key: "name", header: "Name", cell: (row) => row.name }]}
      emptyMessage="No subnets yet"
    />
  );

describe("ResourceTable", () => {
  it("says in the filter what it searches", () => {
    const html = render({ data: [{ id: "1", name: "web" }] });
    expect(html).toContain('placeholder="Search by name"');
    expect(html).toContain('aria-label="Search subnets"');
  });

  it("shows no filter while loading or after an error", () => {
    expect(render({})).not.toContain("placeholder");
    expect(render({ error: new Error("Core is down") })).not.toContain("placeholder");
  });
});
