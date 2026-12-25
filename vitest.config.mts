import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  // Next.js needs `jsx: "preserve"` in tsconfig.json, which Node.js cannot run.
  esbuild: { jsx: "automatic" },
  test: { include: ["tests/unit/**/*.test.{ts,tsx}"] },
});
