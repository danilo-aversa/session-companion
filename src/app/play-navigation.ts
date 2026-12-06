import {createContext} from "react";
export const PlayWorkspaceVisibility=createContext(true);
import type {ContextRef} from "../domain/session-tools/contracts";
import type {MapRoute} from "./native-router";
import {currentActiveBrowserSession,currentBrowserHost} from "../data/browser-host";
import {navigateLive} from "./live-router";
export type PlayMapIntent={sessionId:string;mapId:string;floorId?:string;regionId?:string;ticket:number};
export type PlayToolsIntent={sessionId:string;context:ContextRef|undefined;ticket:number};
let intent:PlayMapIntent|null=null,toolsIntent:PlayToolsIntent|null=null,ticket=0;
const listeners=new Set<()=>void>();
export const subscribePlayMap=(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener)}};
export const currentPlayMap=()=>intent;
export const currentPlayTools=()=>toolsIntent;
/** A local Reader map link for the exact active adventure opens the retained
 * Director map, never a competing local reveal/authority scope. */
export async function openActivePlayMap(route:MapRoute,digest:string,alive:()=>boolean){
 const sid=currentActiveBrowserSession(),host=currentBrowserHost(),from=location.hash;
 if(!sid||!host)return false;
 const snapshot=await host.snapshot(sid);
 if(!alive()||location.hash!==from||host!==currentBrowserHost()||sid!==currentActiveBrowserSession())return false;
 if(snapshot.kind!=="snapshot"||snapshot.snapshot.capability!=="owner"||snapshot.snapshot.status!=="active")return false;
 const a=snapshot.snapshot.adventure;
 if(a.id!==route.id||a.revision!==route.revision||a.digest!==digest)return false;
 toolsIntent=null;
 intent={sessionId:sid,mapId:route.mapId,...(route.floorId?{floorId:route.floorId}:{}),...(route.regionId?{regionId:route.regionId}:{}),ticket:++ticket};
 for(const fn of listeners)fn();
 navigateLive({page:"live-session",sessionId:sid,audience:"owner"});return true;
}

/** Contextual play actions for the active exact package go to the same authority as Director. */
export async function openActivePlayTools(id:string,revision:string,digest:string,context:ContextRef|undefined,alive:()=>boolean){
 const sid=currentActiveBrowserSession(),host=currentBrowserHost(),from=location.hash;if(!sid||!host)return false;
 const result=await host.snapshot(sid);if(!alive()||location.hash!==from||host!==currentBrowserHost()||sid!==currentActiveBrowserSession())return false;
 if(result.kind!=="snapshot"||result.snapshot.capability!=="owner"||result.snapshot.status!=="active")return false;
 const source=result.snapshot.adventure;if(source.id!==id||source.revision!==revision||source.digest!==digest)return false;
 intent=null;toolsIntent={sessionId:sid,context,ticket:++ticket};for(const fn of listeners)fn();navigateLive({page:"live-session",sessionId:sid,audience:"owner"});return true;
}
