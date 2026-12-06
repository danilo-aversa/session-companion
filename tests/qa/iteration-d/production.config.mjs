import {defineConfig} from "@playwright/test";
import {localUrl,config,owner} from "./local-env.mjs";
config();owner();
const origin=localUrl(process.env.QA_D_PRODUCTION_ORIGIN??"http://127.0.0.1:4181");
export default defineConfig({testDir:".",testMatch:"production.browser.mjs",timeout:600000,retries:0,workers:1,outputDir:"test-results/qa-d-production",reporter:[["list"]],use:{baseURL:origin+"/session-companion/",actionTimeout:20000,navigationTimeout:30000,trace:"off",screenshot:"off",video:"off"},webServer:process.env.QA_D_PRODUCTION_ORIGIN?undefined:{command:"npm run preview -- --host 127.0.0.1 --port 4181 --strictPort",url:origin+"/session-companion/",reuseExistingServer:false},projects:["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName}}))});
