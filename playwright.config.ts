import { defineConfig } from "@playwright/test";
import { API_PORT, OIDC, WEB_PORT } from "./tests/integration/settings";

/** Runs the built console in a browser against a stand-in for Core. Run `npm run build` first. */
export default defineConfig({
  testDir: "tests/integration",
  // The tests share one stand-in for Core, which starts empty for each test.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: "retain-on-failure" },
  webServer: [
    {
      command: `node tests/integration/fake-core.mjs ${API_PORT}`,
      port: API_PORT,
    },
    {
      command: `npx next start -p ${WEB_PORT}`,
      port: WEB_PORT,
      env: {
        NEXT_PUBLIC_API_BASE: `http://localhost:${API_PORT}`,
        NEXT_PUBLIC_OIDC_AUTHORITY: OIDC.authority,
        NEXT_PUBLIC_OIDC_CLIENT_ID: OIDC.clientId,
        NEXT_PUBLIC_OIDC_REDIRECT_URI: `http://localhost:${WEB_PORT}/auth/callback`,
        NEXT_PUBLIC_OIDC_POST_LOGOUT_REDIRECT_URI: `http://localhost:${WEB_PORT}`,
      },
    },
  ],
});
