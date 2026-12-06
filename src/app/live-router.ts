import type {GuestCapability,Invite} from "../domain/live/contracts.ts";
import {retainNativeGuestRoute,nativeTableLink,privateLanIPv4,clearNativeGuestRoute} from "../data/native-host.ts";
export type LiveRoute={page:"live-entry"}|{page:"live-join"}|{page:"live-session";sessionId:string;audience?:"owner"|"guest"};
const session=/^#\/live\/(session|owner|guest)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const join=/^#\/live\/join\/(reader|projection|player)\/([a-f0-9]{64})$/;
const table=/^#\/live\/join\/table\/([a-f0-9]{64})$/;
const privateReader=/^#\/live\/join\/table-reader\/([a-f0-9]{64})\/([a-f0-9]{32})$/;
const localTable=/^#\/live\/join\/local\/([0-9.]{7,15})\/([a-f0-9]{64})\/([a-f0-9]{64})$/;
const localReader=/^#\/live\/join\/local-reader\/([0-9.]{7,15})\/([a-f0-9]{64})\/([a-f0-9]{64})\/([a-f0-9]{32})$/;
export function readLiveRoute(hash:string):LiveRoute|null{if(hash==="#/live")return {page:"live-entry"};if(hash==="#/live/join"||join.test(hash)||table.test(hash)||privateReader.test(hash)||localTable.test(hash)||localReader.test(hash))return {page:"live-join"};const m=session.exec(hash);if(m)return {page:"live-session",sessionId:m[2]!,...(m[1]==="owner"||m[1]==="guest"?{audience:m[1]}:{})};return hash.startsWith("#/live/")?{page:"live-entry"}:null;}
export function liveHash(route:LiveRoute){return route.page==="live-entry"?"#/live":route.page==="live-join"?"#/live/join":"#/live/"+(route.audience??"owner")+"/"+route.sessionId;}
export function navigateLive(route:LiveRoute){location.hash=liveHash(route);}
export function takeInviteFragment():{secret:string;capability:GuestCapability}|null{const m=join.exec(location.hash);if(!m)return null;history.replaceState(null,"",location.pathname+"#/live/join");return {capability:m[1] as GuestCapability,secret:m[2]!};}
export function inviteLink(invite:Invite){return location.origin+location.pathname+"#/live/join/"+invite.capability+"/"+invite.nonce;}

/** Strip the shared secret before rendering; no network request includes the fragment. */
export function takeTableFragment():string|null{const local=localTable.exec(location.hash);if(local){history.replaceState(null,"",location.pathname+"#/live/join");if(!privateLanIPv4(local[1]))return null;retainNativeGuestRoute(local[2]!,local[1]!,local[3]!);return local[2]!}const match=table.exec(location.hash);if(!match)return null;clearNativeGuestRoute();history.replaceState(null,"",location.pathname+"#/live/join");return match[1]!}
export function tableLink(token:string){if(!/^[a-f0-9]{64}$/.test(token))throw Error("Invalid table QR");return nativeTableLink(token)??location.origin+location.pathname+"#/live/join/table/"+token}

/** The private Reader credential is consumed from the fragment, never from a query or a shared QR. */
export function takePrivateReaderFragment():{token:string;proof:string}|null{const local=localReader.exec(location.hash);if(local){history.replaceState(null,"",location.pathname+"#/live/join");if(!privateLanIPv4(local[1]))return null;retainNativeGuestRoute(local[2]!,local[1]!,local[3]!);return {token:local[2]!,proof:local[4]!}}const match=privateReader.exec(location.hash);if(!match)return null;clearNativeGuestRoute();history.replaceState(null,"",location.pathname+"#/live/join");return {token:match[1]!,proof:match[2]!}}
export function privateReaderLink(token:string,proof:string){if(!/^[a-f0-9]{64}$/.test(token)||! /^[a-f0-9]{32}$/.test(proof))throw Error("Invalid private Reader QR");return nativeTableLink(token,proof)??location.origin+location.pathname+"#/live/join/table-reader/"+token+"/"+proof}
