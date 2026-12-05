import {defineConfig} from "@playwright/test";
import {resolve} from "node:path";
const baseURL=process.env.QA_LAN_ORIGIN??"http://127.0.0.1:4188/session-companion/";
const command=process.env.QA_LAN_PREVIEW_DIR?"node "+JSON.stringify(resolve(process.env.QA_LAN_PREVIEW_DIR,"preview.mjs"))+" 4188":"npm run preview -- --host 127.0.0.1 --port 4188 --strictPort";
export default defineConfig({testDir:".",testMatch:"lan-preflight.browser.mjs",timeout:180000,retries:0,workers:1,outputDir:"test-results/qa-lan-preflight-run",reporter:[["list"]],use:{baseURL,trace:"off",screenshot:"off",video:"off"},webServer:process.env.QA_LAN_ORIGIN?undefined:{command,url:baseURL,reuseExistingServer:false},projects:["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName}}))});
