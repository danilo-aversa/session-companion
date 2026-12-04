import {describe,it,expect} from "vitest";
import {readTheme,writeTheme,THEME_KEY} from "../../src/app/preferences";
describe("theme preference",()=>{
  it("uses safe light fallback",()=>expect(readTheme(()=>({getItem:()=>null}))).toEqual({theme:"light",warning:null}));
  it("reads only supported values",()=>{expect(readTheme(()=>({getItem:()=>"<script>"})).theme).toBe("light");expect(readTheme(()=>({getItem:()=>"dark"})).theme).toBe("dark");});
  it("persists dark under stable versioned key",()=>{const values=new Map<string,string>();expect(writeTheme("dark",()=>({setItem:(k,v)=>{values.set(k,v);}})).warning).toBeNull();expect(values.get(THEME_KEY)).toBe("dark");});
  it("storage denial does not block app",()=>{const denied=()=>{throw new Error("denied");};expect(readTheme(denied).warning).not.toBeNull();expect(writeTheme("dark",denied).theme).toBe("dark");expect(writeTheme("dark",denied).warning).not.toBeNull();});
});
