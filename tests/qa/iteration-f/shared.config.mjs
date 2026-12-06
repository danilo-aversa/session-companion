import {defineConfig} from "@playwright/test";
import {config,owner,localUrl} from "../iteration-d/local-env.mjs";
config();owner();
const origin=localUrl(process.env.QA_F_LIVE_PRODUCTION_ORIGIN??"http://127.0.0.1:4186");
export default defineConfig({testDir:".",testMatch:"shared-playable.browser.mjs",timeout:600000,retries:0,workers:1,outputDir:"test-results/qa-f-live",reporter:[["list"]],use:{baseURL:origin+"/session-companion/",trace:"off",screenshot:"off",video:"off"},webServer:process.env.QA_F_LIVE_PRODUCTION_ORIGIN?undefined:{command:"npm run preview -- --host 127.0.0.1 --port 4186 --strictPort",url:origin+"/session-companion/",reuseExistingServer:false},projects:["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName}}))});
