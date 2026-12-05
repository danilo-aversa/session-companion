import {defineConfig} from "@playwright/test";import {localUrl,config,owner} from "./local-env.mjs";
config();owner();
const origin=localUrl(process.env.QA_D_APP_ORIGIN??"http://127.0.0.1:4180");
export default defineConfig({testDir:".",testMatch:["live-service.browser.mjs","raw-api.browser.mjs"],timeout:600000,retries:0,workers:1,outputDir:"test-results/qa-d-service",reporter:[["list"]],use:{baseURL:origin+"/session-companion/",trace:"off",screenshot:"off",video:"off"},webServer:process.env.QA_D_APP_ORIGIN?undefined:{command:"npm run dev -- --host 127.0.0.1 --port 4180 --strictPort",url:origin+"/session-companion/",reuseExistingServer:false},projects:["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName}}))});
