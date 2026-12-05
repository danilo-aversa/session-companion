import type { CommandResult,ConnectionState,LiveSnapshot } from "../../domain/live/contracts";

/** Presentation gates only. The server and adapter remain authoritative. */
export function confirmedOnline(state:ConnectionState,network:boolean,fresh:boolean):boolean{
 return network&&fresh&&state.status==="confirmed"&&state.snapshot!==null;
}
export function visibleSnapshot(state:ConnectionState):LiveSnapshot|null{
 if(state.status==="denied"||state.status==="connecting")return null;
 if(state.status==="stale"&&state.snapshot?.capability==="projection")return null;
 return state.snapshot;
}
/** Do not use a newer server version to submit an edit from older rendered data. */
export function sameRenderedSnapshot(rendered:LiveSnapshot|null,current:ConnectionState):boolean{
 return current.status==="confirmed"&&rendered!==null&&current.snapshot!==null&&rendered.id===current.snapshot.id&&rendered.capability===current.snapshot.capability&&rendered.version===current.snapshot.version;
}
export function confirmedReceipt(result:CommandResult,state:ConnectionState,sessionId:string):boolean{
 return (result.kind==="applied"||result.kind==="duplicate")&&state.status==="confirmed"&&state.pending===null&&state.snapshot!==null&&state.snapshot.id===sessionId&&state.snapshot.version>=result.version;
}
