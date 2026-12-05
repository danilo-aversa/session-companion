import {defineConfig} from "@playwright/test";
import {fileURLToPath} from "node:url";
const cwd=fileURLToPath(new URL("../../..",import.meta.url));
export default defineConfig({testDir:".",testMatch:"selected-directory.browser.mjs",timeout:240000,retries:0,workers:1,outputDir:"test-results/qa-directory-run",reporter:[["list"]],use:{baseURL:"http://127.0.0.1:4191/session-companion/",headless:false,channel:"chrome",launchOptions:{args:["--ozone-platform=x11"],env:{...process.env,GTK_USE_PORTAL:"0",LANG:"C.UTF-8"}},trace:"off",screenshot:"off",video:"off"},webServer:{cwd,command:"npm run dev -- --host 127.0.0.1 --port 4191 --strictPort",url:"http://127.0.0.1:4191/session-companion/",reuseExistingServer:false},projects:[{name:"chromium",use:{browserName:"chromium"}}]});
