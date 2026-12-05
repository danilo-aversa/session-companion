import type { MapScope, ProjectionDTO } from "../domain/map/contracts";
import { scopeKey } from "../domain/map/contracts";
import { openProjectionPublisher, type ProjectionPublisher } from "../app/projection-channel";

/** Single active projection per DM application window. Stores ONLY the scoped publisher,
 * never a source map or hidden scene. Survives navigation to Reader. */
let current:{scope:string;channel:string;publisher:ProjectionPublisher;window:Window|null}|null=null;
const listeners=new Set<()=>void>();
function notify(){for(const callback of listeners)callback();}
export function watchProjection(callback:()=>void){listeners.add(callback);return()=>{listeners.delete(callback);};}
function alive(){return current!==null&&current.window!==null&&!current.window.closed;}
export function projectionOpen(scope:MapScope){return alive()&&current?.scope===scopeKey(scope);}
export function closeLocalProjection(){
  const old=current;current=null;
  try{old?.publisher.close();}finally{notify();}
}
/** Must be invoked directly in a user gesture. The new route has no DM identity. */
export function launchProjection(scope:MapScope):void {
  if(projectionOpen(scope)){current?.window?.focus();return;}
  closeLocalProjection();
  const channel=crypto.randomUUID();
  const target=new URL(location.href);target.hash="#/projection/"+channel;
  const publisher=openProjectionPublisher(channel);
  let popup:Window|null=null;
  try{
    popup=window.open(target.href,"sc_projection_"+channel,"popup,width=1000,height=740");
    if(!popup)throw Error("Projection window blocked. Allow pop-ups for this site and retry.");
    // Do not hand over source or storage references. The dedicated route uses only BroadcastChannel.
    try{popup.opener=null;}catch{/* Same-origin local channel remains the only rendering input. */}
    current={scope:scopeKey(scope),channel,publisher,window:popup};notify();
  }catch(error){publisher.close();throw error;}
}
export function publishLocalProjection(scope:MapScope,dto:ProjectionDTO){
  if(!projectionOpen(scope))return false;
  try{current!.publisher.publish(dto);return true;}
  catch(error){closeLocalProjection();throw error;}
}
/** Revocation is intentionally conservative: clear visible geometry before an attempted hide/reset. */
export function blackoutLocalProjection(scope:MapScope,version:number){
  publishLocalProjection(scope,{schemaVersion:1,version,blackout:true,bounds:null,gridMm:0,shapes:[]});
}
if(typeof window!=="undefined"){
  window.addEventListener("pagehide",closeLocalProjection);
}
