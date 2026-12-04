import {defineConfig} from "@playwright/test";
const baseURL=process.env.QA_PROD_URL??"http://127.0.0.1:4173/session-companion/";
export default defineConfig({
  testDir:".",testMatch:["workspace.browser.mjs","performance.browser.mjs"],timeout:180000,
  updateSnapshots:"none",snapshotPathTemplate:"{testDir}/visual-baselines/{projectName}/{arg}{ext}",
  retries:0,workers:1,reporter:[["list"],["html",{open:"never",outputFolder:"qa-report"}]],
  use:{baseURL,trace:"retain-on-failure",screenshot:"only-on-failure",acceptDownloads:true},
  webServer:process.env.QA_PROD_URL?undefined:{
    command:"npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",url:baseURL,reuseExistingServer:false
  },
  projects:["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName}}))
});
