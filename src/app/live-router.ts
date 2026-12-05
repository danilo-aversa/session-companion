import type {GuestCapability,Invite} from "../domain/live/contracts.ts";
export type LiveRoute={page:"live-entry"}|{page:"live-join"}|{page:"live-session";sessionId:string};
const session=/^#\/live\/session\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const join=/^#\/live\/join\/(reader|projection|player)\/([a-f0-9]{64})$/;
export function readLiveRoute(hash:string):LiveRoute|null{if(hash==="#/live")return {page:"live-entry"};if(hash==="#/live/join"||join.test(hash))return {page:"live-join"};const m=session.exec(hash);if(m)return {page:"live-session",sessionId:m[1]!};return hash.startsWith("#/live/")?{page:"live-entry"}:null;}
export function liveHash(route:LiveRoute){return route.page==="live-entry"?"#/live":route.page==="live-join"?"#/live/join":"#/live/session/"+route.sessionId;}
export function navigateLive(route:LiveRoute){location.hash=liveHash(route);}
export function takeInviteFragment():{secret:string;capability:GuestCapability}|null{const m=join.exec(location.hash);if(!m)return null;history.replaceState(null,"",location.pathname+"#/live/join");return {capability:m[1] as GuestCapability,secret:m[2]!};}
export function inviteLink(invite:Invite){return location.origin+location.pathname+"#/live/join/"+invite.capability+"/"+invite.nonce;}
