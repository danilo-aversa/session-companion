import {defineConfig} from "@playwright/test";
export default defineConfig({
  testDir: ".",
  testMatch: ["storage.browser.mjs","gallery.browser.mjs"],
  timeout: 60000,
  retries: 0,
  workers: 1,
  use: {trace:"retain-on-failure",screenshot:"only-on-failure"},
  projects: ["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName}}))
});
