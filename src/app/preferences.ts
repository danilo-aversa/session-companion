export type AppTheme = "light" | "dark";
export const THEME_KEY = "session-companion:theme:v1";
export interface ThemePreference { theme: AppTheme; warning: string | null }
export function readTheme(getStorage:()=>Pick<Storage,"getItem">):ThemePreference {
  try {
    const value=getStorage().getItem(THEME_KEY);
    return {theme:value==="dark"?"dark":"light",warning:null};
  } catch {
    return {theme:"light",warning:"Theme preference storage is unavailable. Changes apply only to this page."};
  }
}
export function writeTheme(theme:AppTheme,getStorage:()=>Pick<Storage,"setItem">):ThemePreference {
  try { getStorage().setItem(THEME_KEY,theme);return {theme,warning:null}; }
  catch { return {theme,warning:"Theme preference could not be saved. Changes apply only to this page."}; }
}
