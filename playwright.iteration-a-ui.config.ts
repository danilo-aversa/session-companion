import {defineConfig} from "@playwright/test";
export default defineConfig({testDir:"tests",testMatch:["**/native-ui.browser.ts","**/iteration-a/reader.browser.mjs","**/iteration-a/offline.browser.mjs","**/iteration-a/performance.browser.mjs"],timeout:180000,workers:1,retries:0,
 reporter:[["list"],["html",{open:"never",outputFolder:"playwright-report/iteration-a"}]],
 use:{baseURL:"http://127.0.0.1:4173/session-companion/",trace:"retain-on-failure",screenshot:"only-on-failure",acceptDownloads:true},
 webServer:{command:"npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",url:"http://127.0.0.1:4173/session-companion/",reuseExistingServer:false},
 projects:["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName:browserName as "chromium"|"firefox"|"webkit"}}))});
