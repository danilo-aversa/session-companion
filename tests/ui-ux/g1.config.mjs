import {defineConfig} from "@playwright/test";
const baseURL="http://127.0.0.1:4189/session-companion/";
export default defineConfig({testDir:".",testMatch:"g1-character.browser.mjs",timeout:120000,retries:0,workers:1,outputDir:"test-results/g1-ui",reporter:[["list"]],use:{baseURL,trace:"off",screenshot:"off",video:"off",acceptDownloads:true,actionTimeout:15000},webServer:{command:"npm run preview -- --host 127.0.0.1 --port 4189 --strictPort",url:baseURL,reuseExistingServer:false},projects:["chromium","webkit"].map(browserName=>({name:browserName,use:{browserName}}))});
