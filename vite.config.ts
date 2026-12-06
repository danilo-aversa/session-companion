import {defineConfig} from "vitest/config";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
export default defineConfig(({command})=>{let candidate="",kitDigest="";if(command==="build"){candidate=execFileSync("git",["rev-parse","HEAD"],{cwd:fileURLToPath(new URL(".",import.meta.url)),encoding:"utf8"}).trim();if(!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(candidate))throw Error("Exact build candidate unavailable");kitDigest=createHash("sha256").update(readFileSync(new URL("./public/authoring-kit.zip",import.meta.url))).digest("hex");}return {base:"/session-companion/",define:{"import.meta.env.VITE_SC_BUILD_CANDIDATE":JSON.stringify(candidate),"import.meta.env.VITE_SC_KIT_SHA256":JSON.stringify(kitDigest)},build:{manifest:true,target:["chrome111","edge111","firefox114","safari12","ios12"],cssTarget:["chrome111","edge111","firefox114","safari16.4","ios16.4"]},test:{include:["tests/development/**/*.test.ts","src/ui/**/*.test.{ts,tsx}","src/views/**/*.test.{ts,tsx}"]}};});
