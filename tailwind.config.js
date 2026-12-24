const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];

/** Builds a color scale from CSS variables. `<alpha-value>` keeps `/30` style modifiers working. */
const scale = (prefix) =>
  Object.fromEntries(
    STEPS.map((step) => [
      step,
      `color-mix(in srgb, var(${prefix}-${step}) calc(<alpha-value> * 100%), transparent)`,
    ])
  );

/** Status colors only need a tint, a line, a solid and an ink. Every step resolves to one of them. */
const statusScale = (name) => {
  const ink = `color-mix(in srgb, var(--status-${name}) calc(<alpha-value> * 100%), transparent)`;
  return {
    50: `var(--status-${name}-bg)`,
    100: `var(--status-${name}-bg)`,
    200: `var(--status-${name}-line)`,
    300: `var(--status-${name}-line)`,
    400: ink,
    500: `var(--status-${name}-solid)`,
    600: ink,
    700: ink,
    800: ink,
    900: ink,
  };
};

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      keyframes: {
        indeterminate: {
          from: { transform: "translateX(-100%)" },
          to: { transform: "translateX(300%)" },
        },
      },
      animation: {
        indeterminate: "indeterminate 1.6s ease-in-out infinite",
      },
      colors: {
        primary: scale("--color-primary"),
        accent: {
          DEFAULT: "var(--color-accent)",
          foreground: "var(--color-accent-fg)",
          hover: "var(--color-accent-hover)",
          soft: "var(--accent-soft)",
          line: "var(--accent-line)",
          ink: "var(--accent-ink)",
        },
        app: "var(--shell-bg)",
        surface: "var(--shell-surface)",
        sunken: "var(--surface-sunken)",
        content: {
          DEFAULT: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          muted: "var(--text-muted)",
        },
        summary: {
          DEFAULT: "var(--summary-bg)",
          border: "var(--summary-border)",
          divider: "var(--summary-divider)",
          value: "var(--summary-value)",
          label: "var(--summary-label)",
          accent: "var(--summary-accent)",
          track: "var(--summary-track)",
        },
        danger: {
          DEFAULT: "var(--status-error-solid)",
          hover: "var(--status-error-solid-hover)",
        },
        /* Top-level so `border-panel` / `text-panel` work (nested `border.panel` does not) */
        panel: "var(--panel-border)",
        border: {
          DEFAULT: "var(--border-default)",
        },
        sidebar: {
          DEFAULT: "var(--sidebar-bg)",
          border: "var(--sidebar-border)",
          item: "var(--sidebar-item)",
          "item-muted": "var(--sidebar-item-muted)",
          hover: "var(--sidebar-hover-bg)",
          active: "var(--sidebar-active-bg)",
          "active-fg": "var(--sidebar-active-fg)",
          badge: "var(--sidebar-badge-bg)",
          "badge-fg": "var(--sidebar-badge-fg)",
        },
        nav: "var(--nav-divider)",
        console: {
          muted: "var(--text-muted)",
          surface: "var(--content-surface)",
          separator: "var(--data-separator)",
          header: "var(--data-header-bg)",
          hover: "var(--data-row-hover)",
          control: "var(--control-border)",
        },
        success: statusScale("success"),
        warning: statusScale("warning"),
        error: statusScale("error"),
        /* Informational states share the edition accent instead of adding another hue. */
        info: {
          50: "var(--accent-soft)",
          100: "var(--accent-soft)",
          200: "var(--accent-line)",
          300: "var(--accent-line)",
          400: "var(--accent-ink)",
          500: "var(--color-accent)",
          600: "var(--accent-ink)",
          700: "var(--accent-ink)",
          800: "var(--accent-ink)",
          900: "var(--accent-ink)",
        },
        nexus: scale("--color-nexus"),
        gray: scale("--color-gray"),
      },
      fontFamily: {
        sans: [
          "Inter Variable",
          "Inter",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "sans-serif",
        ],
        display: ["var(--font-display)"],
        mono: ["JetBrains Mono Variable", "JetBrains Mono", "Fira Code", "SF Mono", "monospace"],
      },
      fontSize: {
        xs: "0.75rem",
        sm: "0.875rem",
        base: "1rem",
        lg: "1.125rem",
        xl: "1.25rem",
        "2xl": "1.5rem",
        "3xl": "1.875rem",
        "4xl": "2.25rem",
        "5xl": "3rem",
      },
      fontWeight: {
        normal: "400",
        medium: "500",
        semibold: "600",
        bold: "700",
      },
      spacing: {
        0: "0",
        1: "0.25rem",
        2: "0.5rem",
        3: "0.75rem",
        4: "1rem",
        5: "1.25rem",
        6: "1.5rem",
        8: "2rem",
        10: "2.5rem",
        12: "3rem",
        16: "4rem",
        20: "5rem",
        24: "6rem",
      },
      borderRadius: {
        none: "0",
        sm: "0.25rem",
        md: "0.375rem",
        lg: "0.5rem",
        xl: "0.75rem",
        full: "9999px",
      },
      boxShadow: {
        sm: "0 1px 2px 0 rgb(0 0 0 / 0.05)",
        md: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
        lg: "0 10px 15px -3px rgb(0 0 0 / 0.1)",
        xl: "0 20px 25px -5px rgb(0 0 0 / 0.1)",
        "2xl": "0 25px 50px -12px rgb(0 0 0 / 0.25)",
        nav: "var(--nav-shadow)",
        surface: "var(--surface-shadow)",
      },
      transitionDuration: {
        fast: "150ms",
        normal: "250ms",
        slow: "350ms",
      },
      transitionTimingFunction: {
        "in-out": "cubic-bezier(0.4, 0, 0.2, 1)",
        out: "cubic-bezier(0, 0, 0.2, 1)",
        in: "cubic-bezier(0.4, 0, 1, 1)",
      },
      screens: {
        sm: "640px",
        md: "768px",
        lg: "1024px",
        xl: "1280px",
        "2xl": "1536px",
      },
      zIndex: {
        dropdown: 10,
        sticky: 20,
        modal: 50,
        toast: 100,
      },
    },
  },
  plugins: [],
};
