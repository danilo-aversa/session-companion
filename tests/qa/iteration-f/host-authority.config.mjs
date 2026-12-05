import {defineConfig} from "@playwright/test";
import {fileURLToPath} from "node:url";
const cwd=fileURLToPath(new URL("../../..",import.meta.url));
const origin="http://127.0.0.1:4189",signal="http://127.0.0.1:4190";
export default defineConfig({testDir:".",testMatch:["host-authority.browser.mjs","host-mounted.browser.mjs"],timeout:240000,retries:0,workers:1,outputDir:"test-results/qa-host-run",reporter:[["list"]],use:{baseURL:origin+"/session-companion/",trace:"off",screenshot:"off",video:"off"},webServer:[{cwd,command:"npm run dev -- --host 127.0.0.1 --port 4189 --strictPort",env:{VITE_SC_SIGNALING_URL:signal},url:origin+"/session-companion/",reuseExistingServer:false},{cwd,command:"node scripts/lan-signal-server.mjs",env:{SC_SIGNAL_PORT:"4190",SC_SIGNAL_ALLOWED_ORIGIN:origin},url:signal+"/health",reuseExistingServer:false,stdout:"pipe",stderr:"pipe"}],projects:["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName}}))});
