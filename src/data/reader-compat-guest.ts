import type {LanGuest} from "./lan-service.ts";
import type {LiveService} from "../domain/live/contracts.ts";
import {validateSnapshotResult,validatePair,validateAdventureIdentity} from "../domain/live/validate.ts";
import {compatRequest,checkedCompatView,COMPAT_WIRE_BYTES,COMPAT_IMAGE_BYTES} from "../domain/adventure/reader-compat-contract.ts";
import {decodeCloudOffer} from "./cloud-channel.ts";
import {openCloudGuest} from "./cloud-guest.ts";
/** Same ECDH admission and authenticated relay, deliberately no Master or ZIP
 * code. A Reader gets only the bounded display RPCs and its own snapshot. */
export function prepareCompatReaderGuest(token:string,name:string,signal:AbortSignal):LanGuest{
 if(decodeCloudOffer(token).capability!=="reader")throw Error("Private Reader access required");
 const g=openCloudGuest(token,name,signal,COMPAT_WIRE_BYTES),{sid,uid,ready,call,close,isClosed,closeListeners}=g;
 const scope=(a:string,b:string)=>{if(a!==b)throw Error("Reader scope denied")};
 const unsupported=async():Promise<never>=>{throw Error("This device is a read-only Reader")};
 const service:LiveService={transport:"lan",cloudRelay:true,
  async identity(){await ready;return isClosed()?null:{uid,anonymous:true}},
  signIn:unsupported,signInGuest:unsupported,async signOut(){close()},list:unsupported,create:unsupported,invite:unsupported,pair:unsupported,
  async pairing(mid){scope(uid,mid);const raw=await call("pairing",[]);if(raw===null)return null;const p=validatePair(raw);scope(uid,p.memberId);scope(sid,p.sessionId);return p;},
  async snapshot(sessionId,since,expected){scope(sid,sessionId);if(expected!==undefined)scope(uid,expected);const result=validateSnapshotResult(await call("snapshot",[since??null]));if(result.kind==="snapshot"){scope(sid,result.snapshot.id);if(result.snapshot.capability!=="reader")throw Error("Reader role differs");}return result;},
  command:unsupported,uploadPackage:unsupported,downloadPackage:unsupported,exportBackup:unsupported,restoreBackup:unsupported,close};
 return {answer:g.answer,sessionId:sid,memberId:uid,capability:"reader",service,ready,isClosed,close,
  icePath:async()=>({local:"cloud",remote:"cloud",protocol:"https"}),listAvailableCharacters:unsupported,claimCharacter:unsupported,
  subscribeClosed(listener){if(isClosed()){listener();return()=>{}}closeListeners.add(listener);return()=>{closeListeners.delete(listener)}},
  async currentTableToken(){const result=await call("table-token",[]);if(result!==null&&(typeof result!=="string"||! /^[a-f0-9]{64}$/.test(result)))throw Error("Invalid table token");return result as string|null;},
  async leave(){if(await call("leave",[])!==true)throw Error("Leave not confirmed");},
  async readReaderCompat(raw){const request=compatRequest(raw);return checkedCompatView(await call("reader-compat-view",[request],120000),request);},
  async readReaderCompatAsset(identity,assetId){const bytes=await call("reader-compat-asset",[validateAdventureIdentity(identity),assetId],120000);if(!(bytes instanceof Uint8Array)||bytes.length<8||bytes.length>COMPAT_IMAGE_BYTES)throw Error("Invalid Reader image");return bytes;}
 };
}
