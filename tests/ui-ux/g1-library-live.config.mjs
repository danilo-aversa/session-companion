import {defineConfig} from "@playwright/test";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../../",import.meta.url));
export default defineConfig({testDir:".",testMatch:"g1-library-live.browser.mjs",timeout:180000,retries:0,workers:1,reporter:[["list"]],use:{baseURL:"http://127.0.0.1:4183/session-companion/",trace:"off",screenshot:"off",video:"off"},webServer:[
 {command:"npm run preview -- --host 127.0.0.1 --port 4183 --strictPort",cwd:root,url:"http://127.0.0.1:4183/session-companion/",reuseExistingServer:false},
 {command:"node scripts/lan-signal-server.mjs",cwd:root,url:"http://127.0.0.1:4184/health",reuseExistingServer:false,env:{SC_SIGNAL_ALLOWED_ORIGIN:"http://127.0.0.1:4183",SC_SIGNAL_PORT:"4184"}}],projects:[{name:"chromium",use:{browserName:"chromium"}}]});
