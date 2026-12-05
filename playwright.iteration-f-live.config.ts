import {defineConfig} from "@playwright/test";
import {config,owner} from "./tests/qa/iteration-d/local-env.mjs";
config();owner();
export default defineConfig({testDir:"tests/development",testMatch:"session-tools-live.browser.mjs",timeout:180000,retries:0,workers:1,outputDir:"test-results/dev-f-live",reporter:[["list"]],use:{baseURL:"http://127.0.0.1:4186/session-companion/",trace:"off",screenshot:"off",video:"off"},webServer:{command:"npm run dev -- --host 127.0.0.1 --port 4186 --strictPort",url:"http://127.0.0.1:4186/session-companion/",reuseExistingServer:false},projects:["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName}}))});
