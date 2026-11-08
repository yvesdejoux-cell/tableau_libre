import { defineConfig, devices } from "@playwright/test";

// Tests de bout en bout dans le navigateur (version web de Tableau Libre), avec de vrais gestes de souris.
// `npm run test:e2e` ; le serveur Vite est lancé s'il ne tourne pas déjà.
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:1420",
    viewport: { width: 1600, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1600, height: 900 } } }],
  webServer: { command: "npm run dev", url: "http://localhost:1420", reuseExistingServer: true },
});
