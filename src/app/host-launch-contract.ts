import {validId} from "../domain/adventure/contracts";
import {HOST_APP} from "../data/native-host";
export type HostPlayIntent={id:string;revision:string;digest:string};
export function hostPlayHash(intent:HostPlayIntent){if(!validId(intent.id)||!validId(intent.revision)||!/^[a-f0-9]{64}$/.test(intent.digest))throw Error("Invalid campaign selection");return "#/host/play/"+intent.id+"/"+intent.revision+"/"+intent.digest}
export function readHostPlayIntent(hash:string):HostPlayIntent|null{const m=/^#\/host\/play\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([a-f0-9]{64})$/.exec(hash);return m?{id:m[1]!,revision:m[2]!,digest:m[3]!}:null}
export type HostIncoming={nonce:string;play:HostPlayIntent|null};
export function readHostIncoming(hash:string):HostIncoming|null{const m=/^#\/host\/transfer\/([a-f0-9]{64})(?:\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([a-f0-9]{64}))?$/.exec(hash);if(!m)return null;if(m[2]&&(!validId(m[2])||!validId(m[3])))return null;return {nonce:m[1]!,play:m[2]?{id:m[2],revision:m[3]!,digest:m[4]!}:null}}
export function cleanHostIncoming(incoming:HostIncoming){return incoming.play?hostPlayHash(incoming.play):"#/host/regrant"}
export function requiresHostRegrant(hash:string){return hash==="#/host/regrant"||!!readHostPlayIntent(hash)||!!readHostIncoming(hash)}
export function compatibleHostCandidate(expected:unknown,actual:unknown){return typeof expected==="string"&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(expected)&&actual===expected}
export function hostOwnerPlayUrl(ownerUrl:string,intent?:HostPlayIntent,regrant=false,nonce?:string){if(ownerUrl!==HOST_APP)throw Error("Invalid local Host address");const url=new URL(ownerUrl);if(nonce){if(!/^[a-f0-9]{64}$/.test(nonce))throw Error("Invalid Host handoff proof");url.hash="#/host/transfer/"+nonce+(intent?hostPlayHash(intent).slice("#/host/play".length):"");}else if(intent)url.hash=hostPlayHash(intent);else if(regrant)url.hash="#/host/regrant";return url.href}
export function hostDownloadLink(raw:unknown):string|null{if(typeof raw!=="string"||!raw)return null;try{const u=new URL(raw);return u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash?u.href:null}catch{return null}}
