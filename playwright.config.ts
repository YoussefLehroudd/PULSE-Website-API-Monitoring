import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/workspace.spec.ts",
  use: {
    baseURL: "http://localhost:4173",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: "node tests/server.mjs",
    url: "http://localhost:4173",
    reuseExistingServer: false,
  },
});
