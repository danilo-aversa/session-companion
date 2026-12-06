import {validId} from "../domain/adventure/contracts";
import {HOST_APP} from "../data/native-host";
export type HostPlayIntent={id:string;revision:string;digest:string};
export function hostPlayHash(intent:HostPlayIntent){if(!validId(intent.id)||!validId(intent.revision)||!/^[a-f0-9]{64}$/.test(intent.digest))throw Error("Invalid campaign selection");return "#/host/play/"+intent.id+"/"+intent.revision+"/"+intent.digest}
export function readHostPlayIntent(hash:string):HostPlayIntent|null{const m=/^#\/host\/play\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([a-f0-9]{64})$/.exec(hash);return m?{id:m[1]!,revision:m[2]!,digest:m[3]!}:null}
export function requiresHostRegrant(hash:string){return hash==="#/host/regrant"||!!readHostPlayIntent(hash)}
export function compatibleHostCandidate(expected:unknown,actual:unknown){return typeof expected==="string"&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(expected)&&actual===expected}
export function hostOwnerPlayUrl(ownerUrl:string,intent?:HostPlayIntent,regrant=false){if(ownerUrl!==HOST_APP)throw Error("Invalid local Host address");const url=new URL(ownerUrl);if(intent)url.hash=hostPlayHash(intent);else if(regrant)url.hash="#/host/regrant";return url.href}
export function hostDownloadLink(raw:unknown):string|null{if(typeof raw!=="string"||!raw)return null;try{const u=new URL(raw);return u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash?u.href:null}catch{return null}}
