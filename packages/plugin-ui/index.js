/** Basic parts for pages of plugins. They use the style that the console gives to every page. */

function append(parent, child) {
  if (Array.isArray(child)) child.forEach((each) => append(parent, each));
  else if (child !== null && child !== undefined && child !== false) parent.append(child);
}

export function h(tag, attributes, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith("on")) element.addEventListener(name.slice(2).toLowerCase(), value);
    else element.setAttribute(name, value === true ? "" : String(value));
  }
  append(element, children);
  return element;
}

export function table(columns, rows, emptyMessage = "Nothing here yet") {
  if (rows.length === 0) return h("p", { class: "muted" }, emptyMessage);
  const cellOf = (tag, column, content, attributes) =>
    h(tag, { ...attributes, class: column.numeric && "numeric" }, content);
  return h(
    "table",
    null,
    h(
      "thead",
      null,
      h(
        "tr",
        null,
        columns.map((c) => cellOf("th", c, c.header, { scope: "col" }))
      )
    ),
    h(
      "tbody",
      null,
      rows.map((row) =>
        h(
          "tr",
          null,
          columns.map((c) => cellOf("td", c, c.cell(row)))
        )
      )
    )
  );
}

function control(field) {
  const { name, type = "text", value, required, options = [], min, max, step } = field;
  if (type === "select") {
    const select = h(
      "select",
      { name, required },
      options.map((option) => h("option", { value: option.value }, option.label))
    );
    if (value !== undefined) select.value = String(value);
    return select;
  }
  if (type === "textarea") return h("textarea", { name, required, rows: 4 }, value ?? "");
  if (type === "checkbox") return h("input", { name, type, required, checked: value === true });
  return h("input", { name, type, required, value, min, max, step: step ?? "any" });
}

function valueOf(field, element) {
  if (field.type === "checkbox") return element.checked;
  if (field.type === "number") return element.value === "" ? null : Number(element.value);
  return element.value;
}

export function form(fields, { submitLabel, onSubmit }) {
  const controls = fields.map(control);
  const problem = h("p", { class: "error", role: "alert", hidden: true });
  const button = h("button", { type: "submit", class: "primary" }, submitLabel);
  const element = h(
    "form",
    null,
    fields.map((field, i) =>
      h(
        "label",
        { class: field.type === "checkbox" ? "checkbox" : "field" },
        field.type === "checkbox" ? [controls[i], field.label] : [field.label, controls[i]],
        field.hint && h("small", null, field.hint)
      )
    ),
    problem,
    button
  );
  element.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    problem.hidden = true;
    try {
      await onSubmit(
        Object.fromEntries(fields.map((field, i) => [field.name, valueOf(field, controls[i])]))
      );
    } catch (error) {
      problem.textContent = error instanceof Error ? error.message : String(error);
      problem.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
  return element;
}
