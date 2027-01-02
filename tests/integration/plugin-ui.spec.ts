import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const PACKAGE = readFileSync("packages/plugin-ui/index.js", "utf8");

/** Runs in the browser with the package as `ui`. */
const draw = (page: import("@playwright/test").Page, script: string) =>
  page.evaluate(
    async ([code, body]) => {
      const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      const ui = await import(url);
      document.body.replaceChildren();
      new Function("ui", body)(ui);
    },
    [PACKAGE, script]
  );

test("the parts for authors draw text as text, and a form with its errors", async ({ page }) => {
  await draw(
    page,
    `const columns = [
       { header: "Name", cell: (row) => row.name },
       { header: "Cost", cell: (row) => row.cost, numeric: true },
     ];
     document.body.append(
       ui.table(columns, [{ name: "<b>web</b>", cost: 12 }]),
       ui.table(columns, [], "No costs yet"),
       ui.h("button", { title: null, onclick: () => (document.title = "clicked") }, "Go", false));`
  );
  await expect(page.getByRole("cell", { name: "<b>web</b>" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "12" })).toHaveClass("numeric");
  await expect(page.getByText("No costs yet")).toBeVisible();
  const go = page.getByRole("button", { name: "Go" });
  await expect(go).not.toHaveAttribute("title");
  await go.click();
  await expect(page).toHaveTitle("clicked");

  await draw(
    page,
    `const fields = [
       { name: "limit", label: "Limit", type: "number", value: 5, hint: "In euros" },
       { name: "floor", label: "Floor", type: "number" },
       { name: "plan", label: "Plan", type: "select", value: "b",
         options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] },
       { name: "notify", label: "Notify", type: "checkbox", value: true },
     ];
     document.body.append(ui.form(fields, {
       submitLabel: "Save",
       onSubmit: async (values) => {
         if (values.limit > 100) throw new Error("This is too much");
         document.title = JSON.stringify(values);
       },
     }));`
  );
  await page.getByLabel("Limit").fill("101");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toHaveText("This is too much");
  await page.getByLabel("Limit").fill("20.5");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveTitle('{"limit":20.5,"floor":null,"plan":"b","notify":true}');
  await expect(page.getByRole("alert")).toBeHidden();
});
