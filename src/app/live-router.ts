import type {GuestCapability,Invite} from "../domain/live/contracts.ts";
export type LiveRoute={page:"live-entry"}|{page:"live-join"}|{page:"live-session";sessionId:string};
const session=/^#\/live\/session\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const join=/^#\/live\/join\/(reader|projection|player)\/([a-f0-9]{64})$/;
const table=/^#\/live\/join\/table\/([a-f0-9]{64})$/;
const privateReader=/^#\/live\/join\/table-reader\/([a-f0-9]{64})\/([a-f0-9]{32})$/;
export function readLiveRoute(hash:string):LiveRoute|null{if(hash==="#/live")return {page:"live-entry"};if(hash==="#/live/join"||join.test(hash)||table.test(hash)||privateReader.test(hash))return {page:"live-join"};const m=session.exec(hash);if(m)return {page:"live-session",sessionId:m[1]!};return hash.startsWith("#/live/")?{page:"live-entry"}:null;}
export function liveHash(route:LiveRoute){return route.page==="live-entry"?"#/live":route.page==="live-join"?"#/live/join":"#/live/session/"+route.sessionId;}
export function navigateLive(route:LiveRoute){location.hash=liveHash(route);}
export function takeInviteFragment():{secret:string;capability:GuestCapability}|null{const m=join.exec(location.hash);if(!m)return null;history.replaceState(null,"",location.pathname+"#/live/join");return {capability:m[1] as GuestCapability,secret:m[2]!};}
export function inviteLink(invite:Invite){return location.origin+location.pathname+"#/live/join/"+invite.capability+"/"+invite.nonce;}

/** Strip the shared secret before rendering; no network request includes the fragment. */
export function takeTableFragment():string|null{const match=table.exec(location.hash);if(!match)return null;history.replaceState(null,"",location.pathname+"#/live/join");return match[1]!}
export function tableLink(token:string){if(!/^[a-f0-9]{64}$/.test(token))throw Error("Invalid table QR");return location.origin+location.pathname+"#/live/join/table/"+token}

/** The private Reader credential is consumed from the fragment, never from a query or a shared QR. */
export function takePrivateReaderFragment():{token:string;proof:string}|null{const match=privateReader.exec(location.hash);if(!match)return null;history.replaceState(null,"",location.pathname+"#/live/join");return {token:match[1]!,proof:match[2]!}}
export function privateReaderLink(token:string,proof:string){if(!/^[a-f0-9]{64}$/.test(token)||! /^[a-f0-9]{32}$/.test(proof))throw Error("Invalid private Reader QR");return location.origin+location.pathname+"#/live/join/table-reader/"+token+"/"+proof}
