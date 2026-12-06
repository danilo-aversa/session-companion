export type AppTheme = "light" | "dark";
const GLINT_KEY="session-companion:arcane-glints:v1";
const glintListeners=new Set<()=>void>();let glintMemory:boolean|undefined;
export function readArcaneGlints(){if(glintMemory!==undefined)return glintMemory;try{return localStorage.getItem(GLINT_KEY)!=="off"}catch{return true}}
export function writeArcaneGlints(enabled:boolean){glintMemory=enabled;try{localStorage.setItem(GLINT_KEY,enabled?"on":"off")}catch{/* appearance only */}glintListeners.forEach(fn=>fn())}
export function subscribeArcaneGlints(fn:()=>void){glintListeners.add(fn);return()=>{glintListeners.delete(fn)}}
export const THEME_KEY = "session-companion:theme:v1";
export interface ThemePreference { theme: AppTheme; warning: string | null }
export function readTheme(getStorage:()=>Pick<Storage,"getItem">):ThemePreference {
  try {
    const value=getStorage().getItem(THEME_KEY);
    return {theme:value==="light"?"light":"dark",warning:null};
  } catch {
    return {theme:"light",warning:"Theme preference storage is unavailable. Changes apply only to this page."};
  }
}
export function writeTheme(theme:AppTheme,getStorage:()=>Pick<Storage,"setItem">):ThemePreference {
  try { getStorage().setItem(THEME_KEY,theme);return {theme,warning:null}; }
  catch { return {theme,warning:"Theme preference could not be saved. Changes apply only to this page."}; }
}

/** Canonical DM setting. Browser preference remains a disposable guest/UI bootstrap cache. */
export async function readDirectoryTheme(repo:import("../data/directory-repository.ts").DirectoryRepository):Promise<{theme:AppTheme;generation:number;preimage:import("../data/directory-repository.ts").DiskPreimage}>{const disk=await repo.read("settings");if(disk.recovered)throw Error("Explicit settings recovery required");if(!disk.bytes)return {theme:"dark",generation:disk.generation,preimage:{generation:disk.generation,token:disk.token,recovered:disk.recovered}};const value=new TextDecoder("utf-8",{fatal:true}).decode(disk.bytes);if(value!=="light"&&value!=="dark")throw Error("Invalid theme setting");return {theme:value,generation:disk.generation,preimage:{generation:disk.generation,token:disk.token,recovered:disk.recovered}}}
export async function writeDirectoryTheme(repo:import("../data/directory-repository.ts").DirectoryRepository,theme:AppTheme,expected:import("../data/directory-repository.ts").DiskPreimage){if(theme!=="light"&&theme!=="dark")throw Error("Invalid theme");const saved=await repo.commit("settings",expected,new TextEncoder().encode(theme));return {theme,generation:saved.generation,preimage:{generation:saved.generation,token:saved.token,recovered:saved.recovered}}}

/** Map theme is a disposable local appearance preference, not game state. */
export type MapAppearanceTheme="blueprint"|"obsidian"|"basalt"|"limestone";
const MAP_THEME_KEY="session-companion:map-theme:v1";
let mapAppearance:MapAppearanceTheme|undefined;
export function readMapAppearance():MapAppearanceTheme{
 if(mapAppearance)return mapAppearance;
 try{const value=localStorage.getItem(MAP_THEME_KEY);return value==="obsidian"||value==="basalt"||value==="limestone"?value:"blueprint"}catch{return "blueprint"}
}
export function writeMapAppearance(theme:MapAppearanceTheme){
 mapAppearance=theme;try{localStorage.setItem(MAP_THEME_KEY,theme)}catch{/* memory-only preference */}
}
