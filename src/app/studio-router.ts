import type {StudioRoute} from "../domain/studio/contracts.ts";
let leaveGuard:(()=>boolean)|null=null,approvedHash:string|null=null;
export function readStudioRoute(hash:string):StudioRoute|null{
 if(hash==="#/studio")return {page:"studio-library"};
 const m=/^#\/studio\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.exec(hash);
 return m?{page:"studio-draft",draftId:m[1]!}:null;
}
/** UI registers a guard for history/hash navigation. Explicit confirmed UI actions
 * call navigateStudio through the mount. Never persist or infer discard consent. */
export function registerStudioLeaveGuard(guard:()=>boolean):()=>void{leaveGuard=guard;return()=>{if(leaveGuard===guard)leaveGuard=null;};}
export function acceptStudioHash(previous:string,next:string):boolean{
 if(previous===next)return true;
 const allowed=approvedHash===next;approvedHash=null;
 if(allowed||readStudioRoute(previous)?.page!=="studio-draft"||!leaveGuard)return true;
 return leaveGuard();
}
export function navigateStudio(route:StudioRoute):void{
 const hash=route.page==="studio-library"?"#/studio":"#/studio/"+route.draftId;
 if(location.hash===hash)return;
 approvedHash=hash;location.hash=hash;
}
