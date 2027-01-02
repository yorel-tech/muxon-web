/** The look of plain elements in the pages of plugins. The classes are described in packages/plugin-ui. */
export const PLUGIN_PAGE_STYLE = `
:host { display: block; color: var(--text-primary); font: 400 0.875rem/1.5 var(--font-sans); }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
h1, h2, h3 { margin: 0 0 1rem; font-family: var(--font-display); font-weight: 600; line-height: 1.25; }
h1 { font-size: 1.5rem; letter-spacing: -0.025em; }
h2 { font-size: 1.125rem; }
h3 { font-size: 1rem; }
p, ul, ol { margin: 0 0 1rem; }
a { color: var(--accent-ink); }
code, pre { font-family: var(--font-mono); font-size: 0.8125rem; }
:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
table { width: 100%; margin-bottom: 1rem; border-collapse: collapse; background: var(--content-surface); }
th, td { padding: 0.625rem 0.75rem; border-bottom: 1px solid var(--data-separator); text-align: left; }
th { background: var(--data-header-bg); color: var(--text-muted); font-size: 0.75rem; font-weight: 500; }
.numeric { text-align: right; font-variant-numeric: tabular-nums; }
button { height: 2.25rem; padding: 0 0.875rem; border: 1px solid var(--control-border); border-radius: 0.5rem;
  background: var(--content-surface); color: var(--text-secondary); font: 500 0.875rem var(--font-sans); cursor: pointer; }
button:hover { background: var(--surface-sunken); }
button:disabled { cursor: not-allowed; opacity: 0.5; }
button.primary { border-color: transparent; background: var(--color-accent); color: var(--color-accent-fg); }
button.primary:hover { background: var(--color-accent-hover); }
button.danger { border-color: transparent; background: var(--status-error-solid); color: #fff; }
button.danger:hover { background: var(--status-error-solid-hover); }
input, select, textarea { min-height: 2.25rem; padding: 0.375rem 0.75rem; border: 1px solid var(--control-border);
  border-radius: 0.5rem; background: var(--content-surface); color: var(--text-primary); font: inherit; }
input[type="checkbox"], input[type="radio"] { min-height: 0; width: 1rem; height: 1rem; padding: 0;
  accent-color: var(--color-accent); }
form { max-width: 32rem; margin-bottom: 1rem; }
label.field { display: block; margin-bottom: 1rem; color: var(--text-secondary); font-weight: 500; }
label.field > :is(input, select, textarea) { display: block; width: 100%; margin-top: 0.375rem; font-weight: 400; }
label.checkbox { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-bottom: 1rem; }
small { display: block; margin-top: 0.375rem; color: var(--text-muted); font-size: 0.75rem; font-weight: 400; }
.muted { color: var(--text-muted); }
.error { color: var(--status-error); }
.card { margin-bottom: 1rem; padding: 1rem; border: 1px solid var(--panel-border); border-radius: 0.75rem;
  background: var(--content-surface); }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; margin-bottom: 1rem; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: 1rem; margin-bottom: 1rem; }
.badge { display: inline-block; padding: 0.125rem 0.5rem; border-radius: 0.375rem; background: var(--status-neutral-bg);
  color: var(--status-neutral); font-size: 0.75rem; font-weight: 500; }
.badge.success { background: var(--status-success-bg); color: var(--status-success); }
.badge.warning { background: var(--status-warning-bg); color: var(--status-warning); }
.badge.error { background: var(--status-error-bg); color: var(--status-error); }
`;
