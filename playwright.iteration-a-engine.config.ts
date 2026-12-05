import {defineConfig} from "@playwright/test";
export default defineConfig({testDir:"tests",testMatch:["**/native-engine.browser.ts","**/iteration-a/storage.browser.mjs"],timeout:180000,workers:1,retries:0,
 use:{baseURL:"http://127.0.0.1:4174/session-companion/",trace:"retain-on-failure",screenshot:"only-on-failure"},
 webServer:{command:"npm run dev -- --host 127.0.0.1 --port 4174 --strictPort",url:"http://127.0.0.1:4174/session-companion/",reuseExistingServer:false},
 projects:["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName:browserName as "chromium"|"firefox"|"webkit"}}))});
