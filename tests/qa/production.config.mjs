import {defineConfig} from "@playwright/test";
import {resolve} from "node:path";
const baseURL=process.env.QA_PROD_URL??"http://127.0.0.1:4173/session-companion/";
export default defineConfig({
  testDir:".",testMatch:["workspace.browser.mjs","performance.browser.mjs","origin.browser.mjs","appearance.browser.mjs","minimal.browser.mjs"],timeout:180000,
  updateSnapshots:"none",snapshotPathTemplate:process.env.QA_VISUAL_REFERENCE_ROOT?resolve(process.env.QA_VISUAL_REFERENCE_ROOT,"{projectName}/{arg}{ext}"):"{testDir}/visual-baselines/{projectName}/{arg}{ext}",
  retries:0,workers:1,outputDir:process.env.QA_EVIDENCE_DIR?resolve(process.env.QA_EVIDENCE_DIR,"results"):"test-results/qa-production",
  reporter:[["list"],["html",{open:"never",outputFolder:process.env.QA_EVIDENCE_DIR?resolve(process.env.QA_EVIDENCE_DIR,"html"):"playwright-report/qa-production"}]],
  use:{baseURL,trace:"retain-on-failure",screenshot:"only-on-failure",acceptDownloads:true},
  webServer:process.env.QA_PROD_URL?undefined:{
    command:"npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",url:baseURL,reuseExistingServer:false
  },
  projects:["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName}}))
});
