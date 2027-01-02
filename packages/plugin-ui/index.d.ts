/** Version 1 of what a page of a plugin gets from the console, and what it can use to draw. */

export interface PageTenant {
  id: string;
  name: string;
}

export interface PageRequest {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Sent as JSON. */
  body?: unknown;
  /** Values that are null or undefined are left out. */
  query?: Record<string, string | number | boolean | null | undefined>;
}

/** What the API answered when it refused. `message` can be shown to the user. */
export interface PageError extends Error {
  status?: number;
  code?: string | null;
}

export interface PageContext {
  /** Language of the console, such as "en". */
  readonly language: string;
  /** The theme now. Colors from the CSS variables of the console follow it by themselves. */
  readonly theme: "light" | "dark";
  /** The open tenant, or null on a page of the system portal. */
  readonly tenant: PageTenant | null;
  /** Permissions of this plugin that the user has here. Use them to leave out controls only. */
  readonly permissions: string[];
  /**
   * Calls a route of this plugin, such as "/items". In the tenant portal it is a route with the
   * scope TENANT for the open tenant, and in the system portal one with the scope SYSTEM.
   */
  api<T = any>(path: string, request?: PageRequest): Promise<T>;
  /** Saves the answer of a route as a file on the computer of the user. */
  download(path: string, fileName: string, request?: PageRequest): Promise<void>;
  /** Opens another page of the console, such as "/tenant/vms". */
  navigate(path: string): void;
  notify(type: "success" | "error" | "info" | "warning", message: string): void;
}

/** Ends what the page started, such as timers. Called when the user leaves. */
export type Cleanup = () => void;

/** Every page exports this as `mount`. The console shows an error when it throws or rejects. */
export type Mount = (
  element: HTMLElement,
  context: PageContext
) => void | Cleanup | Promise<void | Cleanup>;

export type Child = Node | string | number | null | undefined | false | Child[];

/**
 * Creates an element. Names that begin with "on" are listeners, and false or null leaves an
 * attribute out. Text is never read as HTML.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes?: Record<string, unknown> | null,
  ...children: Child[]
): HTMLElementTagNameMap[K];

export interface Column<Row> {
  header: string;
  cell: (row: Row) => Child;
  /** Aligned to the right, for numbers. */
  numeric?: boolean;
}

/** A table, or `emptyMessage` when there are no rows. */
export function table<Row>(columns: Column<Row>[], rows: Row[], emptyMessage?: string): HTMLElement;

export interface Field {
  name: string;
  label: string;
  type?: "text" | "number" | "email" | "date" | "month" | "checkbox" | "textarea" | "select";
  value?: string | number | boolean;
  required?: boolean;
  hint?: string;
  /** For `select`. */
  options?: { value: string; label: string }[];
  min?: number | string;
  max?: number | string;
  step?: number | string;
}

/**
 * A form that is locked while it is sent, and shows what went wrong. Numbers arrive as numbers,
 * or null when the field is empty, and checkboxes as booleans.
 */
export function form(
  fields: Field[],
  options: {
    submitLabel: string;
    onSubmit: (values: Record<string, any>) => void | Promise<void>;
  }
): HTMLFormElement;
