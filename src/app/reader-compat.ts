import type {LanGuest} from "../data/lan-service.ts";
import type {AdventureIdentity} from "../domain/live/contracts.ts";
import {joinTableAdmission,resumeTableAdmission,hasTableResume,updateTableResumeToken,clearTableResume,TableCredentialRecovery} from "../data/lan-signaling.ts";
import {CLOUD_ORIGIN} from "../data/cloud-config.ts";
import {prepareCompatReaderGuest} from "../data/reader-compat-guest.ts";
import {checkedCompatView,sameCompatIdentity,type CompatTarget,type CompatNode,type CompatRequest} from "../domain/adventure/reader-compat-contract.ts";
import "./reader-compat.css";
const invitation=/^#\/live\/join\/table-reader\/([a-f0-9]{64})\/([a-f0-9]{32})$/;
const guestRoute=/^#\/live\/guest\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const outline:CompatTarget={kind:"outline"};
function parseLink(raw:string){try{if(raw.length>1024)return null;const u=new URL(raw.trim());if(u.origin!==location.origin||!/^\/session-companion\/(?:index\.html)?$/.test(u.pathname)||u.search||u.username||u.password)return null;return invitation.exec(u.hash)}catch{return null}}
function element<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e}
// Static Lucide geometry: never interpret adventure content as SVG or HTML.
const glyphs={book:"M4 19.5A2.5 2.5 0 0 1 6.5 17H20 M6.5 2H20V22H6.5A2.5 2.5 0 0 1 4 19.5V4.5A2.5 2.5 0 0 1 6.5 2Z",contents:"M8 6H21 M8 12H21 M8 18H21 M3 6H3.01 M3 12H3.01 M3 18H3.01",back:"M19 12H5 M12 19L5 12 12 5",refresh:"M20 7V3L16 7 M4 17V21L8 17 M20 7A9 9 0 0 0 5 5 M4 17A9 9 0 0 0 19 19",leave:"M10 17L15 12 10 7 M15 12H3 M15 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H15",minus:"M5 12H19",plus:"M12 5V19 M5 12H19",chevron:"M9 18L15 12 9 6",image:"M21 19V5A2 2 0 0 0 19 3H5A2 2 0 0 0 3 5V19A2 2 0 0 0 5 21H19A2 2 0 0 0 21 19Z M3 16L8 11 13 16 16 13 21 18 M8.5 7.5H8.51"} as const;
function glyph(name:keyof typeof glyphs){
 const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
 svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("width","20");svg.setAttribute("height","20");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","1.75");svg.setAttribute("stroke-linecap","round");svg.setAttribute("stroke-linejoin","round");svg.setAttribute("aria-hidden","true");svg.setAttribute("focusable","false");
 const path=document.createElementNS("http://www.w3.org/2000/svg","path");path.setAttribute("d",glyphs[name]);svg.appendChild(path);return svg;
}
function iconButton(name:keyof typeof glyphs,label:string){
 const b=element("button");b.type="button";b.className="sc-compat-icon";b.setAttribute("aria-label",label);b.title=label;b.appendChild(glyph(name));return b;
}
function imageType(b:Uint8Array){if([137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v))return "image/png";if(b[0]===255&&b[1]===216&&b[b.length-2]===255&&b[b.length-1]===217)return "image/jpeg";throw Error("Invalid Reader raster");}
export function mountCompatReader(root:HTMLElement){
 document.documentElement.classList.add("sc-compat-reader");
 root.textContent="";
 const shell=element("main"),head=element("header"),brand=element("strong","Reader"),status=element("p","Connecting…");status.setAttribute("role","status");
 const identityBar=element("div");identityBar.className="sc-compat-identity";identityBar.appendChild(glyph("book"));identityBar.appendChild(brand);
 const nav=element("nav"),contents=iconButton("contents","Contents"),back=iconButton("back","Back"),reconnect=iconButton("refresh","Reconnect"),leave=iconButton("leave","Leave");
 nav.setAttribute("aria-label","Reader navigation");
 const typeControls=element("div"),smaller=iconButton("minus","Decrease reading size"),larger=iconButton("plus","Increase reading size"),sizeLabel=element("output","18");typeControls.className="sc-compat-type";sizeLabel.setAttribute("aria-label","Reading size in pixels");
 typeControls.appendChild(smaller);typeControls.appendChild(sizeLabel);typeControls.appendChild(larger);
 nav.appendChild(back);nav.appendChild(contents);nav.appendChild(typeControls);nav.appendChild(reconnect);nav.appendChild(leave);
 const toolbar=element("div");toolbar.className="sc-compat-toolbar";toolbar.appendChild(identityBar);toolbar.appendChild(nav);
 head.appendChild(toolbar);head.appendChild(status);shell.appendChild(head);
 const joinBox=element("section"),label=element("label","Private Reader link"),link=element("input"),join=element("button","Connect Reader");
 joinBox.className="sc-compat-join";join.className="sc-compat-primary";join.type="button";
 link.type="text";link.autocomplete="off";link.spellcheck=false;link.maxLength=1024;link.placeholder="Paste the private link";label.appendChild(link);joinBox.appendChild(label);joinBox.appendChild(join);shell.appendChild(joinBox);
 const doc=element("article"),title=element("h1"),body=element("div");body.className="sc-compat-prose";doc.appendChild(title);doc.appendChild(body);shell.appendChild(doc);root.appendChild(shell);
 let readingSize=18;
 function resizeReading(delta:number){readingSize=Math.max(16,Math.min(26,readingSize+delta));body.style.fontSize=readingSize+"px";sizeLabel.textContent=String(readingSize);smaller.disabled=readingSize<=16;larger.disabled=readingSize>=26;}
 smaller.addEventListener("click",()=>resizeReading(-1));larger.addEventListener("click",()=>resizeReading(1));
 let guest:LanGuest|null=null,identity:AdventureIdentity|null=null,sessionId:string|null=null,leaseUntil=0,lastToken=0,stopped=false,suspended=false,authEpoch=0,imagesPending=0,polling=false,connecting=false,terminal=false,connectTicket=0,pageTicket=0,attempt=0,target:CompatTarget=outline,historyStack:CompatTarget[]=[];
 let timer:ReturnType<typeof setTimeout>|undefined,retryTimer:ReturnType<typeof setTimeout>|undefined,controller:AbortController|null=null,detach:(()=>void)|null=null;
 let pendingInvite:{token:string;proof:string}|null=null;
 const urls=new Set<string>();
 const active=()=>!stopped&&!suspended&&!terminal&&!document.hidden&&navigator.onLine!==false;
 const authorized=()=>active()&&!!guest&&!guest.isClosed()&&!!identity&&Date.now()<leaseUntil;
 function controls(){const ok=authorized();contents.disabled=!ok||target.kind==="outline";contents.setAttribute("aria-current",ok&&target.kind==="outline"?"page":"false");back.disabled=!ok||historyStack.length===0;head.setAttribute("data-connected",ok?"true":"false");leave.disabled=!guest||guest.isClosed()||connecting;reconnect.disabled=connecting||(!sessionId&&!pendingInvite);join.disabled=connecting;joinBox.hidden=!!guest&&!guest.isClosed()&&ok;}
 function clearPage(){pageTicket++;title.textContent="";body.textContent="";doc.removeAttribute("data-page");for(const url of urls)URL.revokeObjectURL(url);urls.clear();controls();}
 function fence(message:string){authEpoch++;leaseUntil=0;identity=null;clearPage();status.textContent=message;controls();}
 function clearTimers(){clearTimeout(timer);clearTimeout(retryTimer);timer=undefined;retryTimer=undefined;}
 function schedule(){clearTimeout(timer);if(active()&&guest&&!guest.isClosed())timer=setTimeout(()=>void poll(),1800);}
 function scheduleReconnect(){if(!active()||!sessionId||!hasTableResume(sessionId)||connecting||attempt>=8)return;clearTimeout(retryTimer);const ms=Math.min(30000,1000*Math.pow(2,attempt++));retryTimer=setTimeout(()=>void connect(),ms);}
 function render(nodes:CompatNode[],container:HTMLElement,request:CompatRequest,g:LanGuest,ticket:number){
  for(const node of nodes){
   if(node.kind==="text"){container.appendChild(document.createTextNode(node.text));continue;}
   if(node.kind==="element"){const e=element(node.tag);render(node.children,e,request,g,ticket);if(node.tag==="table"){const wrapper=element("div");wrapper.className="sc-compat-table-scroll";wrapper.appendChild(e);container.appendChild(wrapper);}else container.appendChild(e);continue;}
   if(node.kind==="jump"){const b=element("button",node.label);b.type="button";b.className="sc-compat-link";if(request.target.kind==="outline"){b.appendChild(glyph("chevron"));}b.addEventListener("click",()=>void navigate(node.target));container.appendChild(b);continue;}
   const b=element("button",node.alt?"Show image: "+node.alt:"Show image");b.type="button";b.className="sc-compat-image-button";b.insertBefore(glyph("image"),b.firstChild);b.addEventListener("click",async()=>{
    if(!authorized()||guest!==g||ticket!==pageTicket||!identity||!sameCompatIdentity(identity,request.identity)||!g.readReaderCompatAsset||urls.size+imagesPending>=8)return;
    imagesPending++;b.disabled=true;b.textContent="Loading image…";
    try{
     const bytes=await g.readReaderCompatAsset(request.identity,node.assetId);
     if(!authorized()||guest!==g||ticket!==pageTicket||!identity||!sameCompatIdentity(identity,request.identity))return;
     const url=URL.createObjectURL(new Blob([Uint8Array.from(bytes).buffer],{type:imageType(bytes)}));urls.add(url);
     const img=element("img");img.alt=node.alt;img.addEventListener("error",()=>{URL.revokeObjectURL(url);urls.delete(url);if(img.parentNode)img.parentNode.replaceChild(element("span","Image unavailable: "+node.alt),img)});img.src=url;
     if(b.parentNode)b.parentNode.replaceChild(img,b);
    }catch{if(ticket===pageTicket){b.disabled=false;b.textContent="Retry image: "+node.alt;}}finally{imagesPending--;}
   });container.appendChild(b);
  }
 }
 async function loadPage(){
  const g=guest,id=identity;if(!g||!id||!authorized()||!g.readReaderCompat)return;
  clearPage();const ticket=pageTicket,request={identity:{...id},target};title.textContent="Opening page…";
  try{
   const raw=await g.readReaderCompat(request),view=checkedCompatView(raw,request);
   if(ticket!==pageTicket||guest!==g||!authorized()||!identity||!sameCompatIdentity(identity,id))return;
   const content=element("div");render(view.nodes,content,request,g,ticket);title.textContent=view.title;doc.setAttribute("data-page",view.target.kind);body.textContent="";body.appendChild(content);window.scrollTo(0,0);
  }catch{if(ticket===pageTicket&&guest===g&&authorized()){title.textContent="Page unavailable";const b=element("button","Retry page");b.addEventListener("click",()=>void loadPage());body.appendChild(b);}}
  controls();
 }
 async function navigate(next:CompatTarget){if(!authorized())return;historyStack.push(target);if(historyStack.length>64)historyStack.shift();target=next;await loadPage();}
 async function poll(){
  if(!active()||!guest||guest.isClosed()||polling)return;polling=true;
  const g=guest,ticket=connectTicket,epoch=authEpoch;
  try{
   const result=await g.service.snapshot(g.sessionId,undefined,g.memberId);
   if(ticket!==connectTicket||epoch!==authEpoch||guest!==g||!active())return;
   if(result.kind==="denied"){terminal=true;fence("Reader access revoked. Ask the Master for a new private link.");g.close();return;}
   if(result.kind!=="snapshot"||result.snapshot.capability!=="reader"||result.snapshot.status!=="active"||Date.parse(result.snapshot.expiresAt)<=Date.now())throw Error("Reader authorization unavailable");
   if(!result.snapshot.packageReady){fence("Waiting for the authorized adventure…");return;}
   const changed=!identity||!sameCompatIdentity(identity,result.snapshot.adventure);identity=result.snapshot.adventure;leaseUntil=Date.now()+8000;attempt=0;status.textContent="Connected";controls();
   if(changed)void loadPage();
   if(Date.now()-lastToken>=15000){lastToken=Date.now();void g.currentTableToken().then(token=>{if(token&&guest===g)updateTableResumeToken(g.sessionId,g.memberId,token)}).catch(()=>undefined);}
  }catch{if(ticket===connectTicket&&epoch===authEpoch&&guest===g){fence("Reader connection interrupted. Reconnecting…");g.close();scheduleReconnect();}}
  finally{polling=false;schedule();}
 }
 async function connect(token?:string,proof?:string,readmit?:TableCredentialRecovery){
  if(connecting||stopped||!token&&(!active()||!sessionId||!hasTableResume(sessionId)))return;
  if(token&&proof){pendingInvite={token,proof};terminal=false;attempt=0;target=outline;historyStack=[];}
  if(!active()){status.textContent="Reader paused. Reconnect when online.";controls();return;}
  clearTimers();controller?.abort();detach?.();detach=null;guest?.close();guest=null;fence("Connecting to the private Reader…");connecting=true;controls();
  const ticket=++connectTicket,c=new AbortController();controller=c;
  try{
   const value=token&&proof?await joinTableAdmission(token,"reader","Reader",proof,CLOUD_ORIGIN,c.signal,undefined,readmit,prepareCompatReaderGuest):await resumeTableAdmission(sessionId!,c.signal,prepareCompatReaderGuest);
   if(ticket!==connectTicket||c.signal.aborted||stopped){value.close();return;}
   if(value.capability!=="reader"){value.close();throw Error("Private Reader required");}
   guest=value;sessionId=value.sessionId;pendingInvite=null;lastToken=0;attempt=0;
   history.replaceState(null,"",location.pathname+"#/live/guest/"+sessionId);
   detach=value.subscribeClosed(()=>{if(guest===value&&!stopped&&!terminal){fence("Reader disconnected. Reconnecting…");scheduleReconnect()}});
   link.value="";void poll();
  }catch(e){
   if(ticket!==connectTicket||c.signal.aborted||stopped)return;
   if(e instanceof TableCredentialRecovery){pendingInvite=null;terminal=true;fence(e.message);
    if(token&&proof&&e.canReadmit){const b=element("button","Confirm new Reader device");b.addEventListener("click",()=>{b.disabled=true;void connect(token,proof,e)});body.appendChild(b);}
   }else{fence("Reader connection could not be confirmed. Use the current private Reader link.");}
  }finally{if(ticket===connectTicket){connecting=false;controller=null;controls();if(!guest&&!terminal&&!token)scheduleReconnect();}}
 }
 function wake(){if(!active())return;if(pendingInvite&&!connecting){void connect(pendingInvite.token,pendingInvite.proof);return;}if(guest&&!guest.isClosed()){void poll();return;}if(sessionId&&hasTableResume(sessionId)){clearTimeout(retryTimer);void connect();}}
 function hide(){if(document.hidden){clearTimers();fence("Reader paused");}else wake();}
 function offline(){clearTimers();fence("Offline · reconnect to read");}
 function pagehide(){suspended=true;clearTimers();fence("Reader paused");}
 function pageshow(){suspended=false;wake();}
 function submit(){const m=parseLink(link.value);link.value="";if(!m){status.textContent="Use the current private Reader link from the Master.";return;}void connect(m[1]!,m[2]!);}
 contents.addEventListener("click",()=>void navigate(outline));back.addEventListener("click",()=>{const p=historyStack.pop();if(p&&authorized()){target=p;void loadPage();}});reconnect.addEventListener("click",()=>{if(!terminal){attempt=0;wake();}else status.textContent="Access ended. Use the current private Reader link."});
 join.addEventListener("click",submit);link.addEventListener("keydown",event=>{if(event.key==="Enter")submit()});
 leave.addEventListener("click",async()=>{const g=guest;if(!g)return;leave.disabled=true;try{await g.leave();terminal=true;detach?.();detach=null;g.close();guest=null;sessionId=null;pendingInvite=null;clearTableResume();history.replaceState(null,"",location.pathname+"#/live/join");fence("Reader left the table");}catch{status.textContent="Leave not confirmed. Reconnect or ask the Master to remove this device.";}controls();});
 window.addEventListener("online",wake);window.addEventListener("offline",offline);window.addEventListener("pageshow",pageshow);window.addEventListener("pagehide",pagehide);window.addEventListener("focus",wake);document.addEventListener("visibilitychange",hide);
 setInterval(()=>{if(identity&&Date.now()>=leaseUntil)fence("Waiting for confirmed Reader access…");},500);
 function route(){
  const m=invitation.exec(location.hash),saved=guestRoute.exec(location.hash);
  if(m){history.replaceState(null,"",location.pathname+"#/live/join");void connect(m[1]!,m[2]!);return;}
  if(saved&&hasTableResume(saved[1]!)){sessionId=saved[1]!;void connect();return;}
  status.textContent="Open or paste the Master’s private Reader link. This browser supports Reader mode only.";controls();
 }
 window.addEventListener("hashchange",()=>{if(invitation.test(location.hash))route();});
 route();
}
