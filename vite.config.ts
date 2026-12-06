import {defineConfig} from "vitest/config";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
export default defineConfig(({command})=>{let candidate="";if(command==="build"){candidate=execFileSync("git",["rev-parse","HEAD"],{cwd:fileURLToPath(new URL(".",import.meta.url)),encoding:"utf8"}).trim();if(!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(candidate))throw Error("Exact build candidate unavailable");}return {base:"/session-companion/",define:{"import.meta.env.VITE_SC_BUILD_CANDIDATE":JSON.stringify(candidate)},build:{manifest:true},test:{include:["tests/development/**/*.test.ts","src/ui/**/*.test.{ts,tsx}","src/views/**/*.test.{ts,tsx}"]}};});
