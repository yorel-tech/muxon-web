# Pages of Muxon plugins

Types and basic parts for the pages that a plugin adds to the console. The package is not on npm. Copy this folder
into your plugin, or install it from a checkout with `npm install ../muxon-web/packages/plugin-ui`.

A page is one JavaScript file that exports `mount`. Muxon delivers only this file, so bundle what it imports, for
example with `npx esbuild page.ts --bundle --format=esm --minify --outfile=page.js`. It can have 5 MB at most.

```ts
import { form, h, table, type Mount } from "@muxon/plugin-ui";

export const mount: Mount = async (element, context) => {
  const list = h("div");
  const load = async () => {
    const { items } = await context.api("/items");
    list.replaceChildren(
      table([{ header: "Name", cell: (item) => item.text }], items, "No items yet")
    );
  };
  element.append(h("h1", null, "Items"), list);
  if (context.permissions.includes("sample:write")) {
    element.append(
      form([{ name: "text", label: "New item", required: true }], {
        submitLabel: "Add",
        onSubmit: async (values) => {
          await context.api("/items", { method: "POST", body: values });
          await load();
          context.notify("success", "The item was added");
        },
      })
    );
  }
  await load();
};
```

- `mount` can return a function that ends what the page started, such as timers.
- The page is in a shadow root, so its styles do not reach the console. React and other libraries work in it: render
  into `element`.
- Plain elements have the look of the console: headings, tables, buttons, inputs and links. The classes are `primary`
  and `danger` for a button, `card`, `row`, `grid`, `muted`, `error`, `badge` with `success`, `warning` or `error`, and
  `numeric` for a table cell.
- For your own styles, use the CSS variables of the console, so that the page follows the theme: `--text-primary`,
  `--text-muted`, `--content-surface`, `--surface-sunken`, `--data-separator`, `--color-accent`, `--accent-ink`,
  `--status-success`, `--status-warning`, `--status-error`, `--font-sans` and `--font-mono`.
- Text that the plugin did not write itself goes in as text, never with `innerHTML`. The page runs with the rights of
  the user who opens it.

[`index.d.ts`](index.d.ts) describes everything that the page gets. The guide for the plugin itself is
`dev-docs/plugins.md` in `muxon-core`.
