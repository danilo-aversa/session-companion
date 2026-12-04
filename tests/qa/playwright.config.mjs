import {defineConfig} from "@playwright/test";
import {resolve} from "node:path";
const baseURL=process.env.QA_DEV_URL??"http://127.0.0.1:4174/session-companion/";
export default defineConfig({
  testDir:".",
  testMatch:["storage.browser.mjs","gallery.browser.mjs"],
  timeout:60000,retries:0,workers:1,
  outputDir:process.env.QA_EVIDENCE_DIR?resolve(process.env.QA_EVIDENCE_DIR,"results"):"test-results/qa-dev",
  reporter:[["list"],["html",{open:"never",outputFolder:process.env.QA_EVIDENCE_DIR?resolve(process.env.QA_EVIDENCE_DIR,"html"):"playwright-report/qa-dev"}]],
  use:{baseURL,trace:"retain-on-failure",screenshot:"only-on-failure"},
  webServer:process.env.QA_DEV_URL?undefined:{command:"npm run dev -- --host 127.0.0.1 --port 4174 --strictPort",url:baseURL,reuseExistingServer:false},
  projects:["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName}}))
});
