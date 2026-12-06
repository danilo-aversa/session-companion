import {defineConfig} from "@playwright/test";
import {fileURLToPath} from "node:url";
const cwd=fileURLToPath(new URL("../../..",import.meta.url));
const baseURL="http://127.0.0.1:4192/session-companion/";
export default defineConfig({testDir:".",testMatch:"migration-negative.browser.mjs",timeout:120000,retries:0,workers:1,reporter:[["list"]],use:{baseURL,trace:"off",screenshot:"off",video:"off"},webServer:{cwd,command:"npm run dev -- --host 127.0.0.1 --port 4192 --strictPort",url:baseURL,reuseExistingServer:false},projects:[{name:"chromium",use:{browserName:"chromium"}}]});
