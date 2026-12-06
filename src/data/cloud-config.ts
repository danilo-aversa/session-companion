/** Only the authorized project's public endpoint and publishable key. No privileged credentials. */
export const CLOUD_ORIGIN="https://hsxqloubqofkwdtsgtai.supabase.co";
const PUBLISHABLE="sb_publishable_k8MnK94dD_5iKXGxz9KaVQ_lY6kiKh6";
export class CloudHttpError extends Error{constructor(readonly status:number){super("Cloud relay unavailable ("+status+")");this.name="CloudHttpError"}}
export async function cloudRpc(path:string,auth:string|null,method="GET",body:unknown={},signal?:AbortSignal):Promise<unknown>{
 const controller=new AbortController(),abort=()=>controller.abort(),timer=setTimeout(abort,8000);signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted)abort();
 try{
  const res=await fetch(CLOUD_ORIGIN+"/rest/v1/rpc/sc_relay_v1",{method:"POST",headers:{apikey:PUBLISHABLE,"Content-Type":"application/json"},body:JSON.stringify({p_method:method,p_path:path,p_auth:auth,p_body:body??{}}),credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer",signal:controller.signal});
  if(!res.ok)throw new CloudHttpError(res.status);
  const reader=res.body?.getReader();if(!reader)throw Error("Cloud response unavailable");
  let size=0;const chunks:Uint8Array[]=[];try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>512*1024){await reader.cancel();throw Error("Cloud response limit")}chunks.push(value)}}finally{reader.releaseLock()}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}
  const x=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  if(!x||!Number.isInteger(x.status))throw Error("Cloud protocol mismatch");if(x.status<200||x.status>=300)throw new CloudHttpError(x.status);return x.data;
 }finally{clearTimeout(timer);signal?.removeEventListener("abort",abort)}
}
