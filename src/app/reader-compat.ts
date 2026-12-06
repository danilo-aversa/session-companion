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
const glyphs={panelLeft:"M3 5H21V19H3Z M9 5V19",panelRight:"M3 5H21V19H3Z M15 5V19",close:"M18 6L6 18 M6 6L18 18",next:"M5 12H19 M12 5L19 12 12 19",bookmark:"M6 4H18V21L12 17 6 21Z",focus:"M8 3H3V8 M16 3H21V8 M21 16V21H16 M8 21H3V16",sun:"M12 2V4 M12 20V22 M2 12H4 M20 12H22 M4.93 4.93L6.34 6.34 M17.66 17.66L19.07 19.07 M4.93 19.07L6.34 17.66 M17.66 6.34L19.07 4.93 M17 12A5 5 0 1 1 7 12A5 5 0 1 1 17 12",moon:"M20.9 13.35A9 9 0 1 1 10.65 3.1A7 7 0 0 0 20.9 13.35Z",book:"M4 19.5A2.5 2.5 0 0 1 6.5 17H20 M6.5 2H20V22H6.5A2.5 2.5 0 0 1 4 19.5V4.5A2.5 2.5 0 0 1 6.5 2Z",contents:"M8 6H21 M8 12H21 M8 18H21 M3 6H3.01 M3 12H3.01 M3 18H3.01",back:"M19 12H5 M12 19L5 12 12 5",refresh:"M20 7V3L16 7 M4 17V21L8 17 M20 7A9 9 0 0 0 5 5 M4 17A9 9 0 0 0 19 19",leave:"M10 17L15 12 10 7 M15 12H3 M15 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H15",minus:"M5 12H19",plus:"M12 5V19 M5 12H19",chevron:"M9 18L15 12 9 6",image:"M21 19V5A2 2 0 0 0 19 3H5A2 2 0 0 0 3 5V19A2 2 0 0 0 5 21H19A2 2 0 0 0 21 19Z M3 16L8 11 13 16 16 13 21 18 M8.5 7.5H8.51"} as const;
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
 const identityBar=element("div");identityBar.className="sc-compat-identity";const identityCopy=element("div");identityCopy.appendChild(brand);identityCopy.appendChild(status);identityBar.appendChild(identityCopy);
 const nav=element("nav"),contents=iconButton("panelLeft","Contents"),reference=iconButton("panelRight","Reference"),back=iconButton("back","Back to previous view"),reconnect=iconButton("refresh","Refresh"),leave=iconButton("leave","Exit Reader");
 nav.setAttribute("aria-label","Reader connection");nav.appendChild(reconnect);nav.appendChild(leave);
 const typeControls=element("div"),smaller=iconButton("minus","Decrease reading size"),larger=iconButton("plus","Increase reading size"),sizeLabel=element("output","18");typeControls.className="sc-compat-type";sizeLabel.setAttribute("aria-label","Reading size in pixels");
 typeControls.appendChild(smaller);typeControls.appendChild(sizeLabel);typeControls.appendChild(larger);
 const toolbar=element("div");toolbar.className="sc-compat-toolbar";toolbar.appendChild(identityBar);toolbar.appendChild(nav);head.appendChild(toolbar);shell.appendChild(head);
 const joinBox=element("section"),label=element("label","Private Reader link"),link=element("input"),join=element("button","Connect Reader");
 joinBox.className="sc-compat-join";join.className="sc-compat-primary";join.type="button";
 link.type="text";link.autocomplete="off";link.spellcheck=false;link.maxLength=1024;link.placeholder="Paste the private link";label.appendChild(link);joinBox.appendChild(label);joinBox.appendChild(join);shell.appendChild(joinBox);
 const doc=element("article"),title=element("h1"),body=element("div"),docHead=element("div"),crumb=element("div"),bookmark=iconButton("bookmark","Save bookmark"),progress=element("div"),progressText=element("span"),track=element("span"),fill=element("i");
 docHead.className="sc-compat-doc-head";crumb.className="sc-compat-crumb";docHead.appendChild(crumb);docHead.appendChild(bookmark);progress.className="sc-compat-progress";track.className="sc-compat-track";track.appendChild(fill);progress.appendChild(progressText);progress.appendChild(track);
 body.className="sc-compat-prose";doc.appendChild(docHead);doc.appendChild(title);doc.appendChild(progress);doc.appendChild(body);shell.appendChild(doc);
 const footer=element("nav"),previousDoc=element("button","Previous"),nextDoc=element("button","Next");footer.className="sc-compat-pagination";previousDoc.type=nextDoc.type="button";footer.appendChild(previousDoc);footer.appendChild(nextDoc);doc.appendChild(footer);
 const scrim=element("button");scrim.type="button";scrim.className="sc-compat-scrim";scrim.setAttribute("aria-label","Close sidebar");scrim.tabIndex=-1;shell.appendChild(scrim);
 function rail(name:string,side:string){const panel=element("aside"),heading=element("div"),close=iconButton("close","Close "+name),content=element("div");panel.className="sc-compat-rail sc-compat-"+side;panel.id="sc-compat-"+side;panel.setAttribute("aria-label",name);panel.setAttribute("aria-hidden","true");heading.className="sc-compat-rail-heading";heading.appendChild(element("h2",name));heading.appendChild(close);panel.appendChild(heading);panel.appendChild(content);shell.appendChild(panel);close.addEventListener("click",()=>setPanel(null));return {panel,content};}
 const left=rail("Contents","left"),right=rail("On this page","right");
 const query=element("input");query.type="search";query.placeholder="Search section titles";query.setAttribute("aria-label","Search section titles");left.content.appendChild(query);
 const tabs=element("div"),chapters=element("button","Chapters"),bookmarks=element("button","Bookmarks");tabs.className="sc-compat-tabs";chapters.type=bookmarks.type="button";tabs.appendChild(chapters);tabs.appendChild(bookmarks);left.content.appendChild(tabs);
 const toc=element("div");left.content.appendChild(toc);
 const drawer=element("section"),handle=element("button"),grip=element("span"),drawerBody=element("div"),pages=element("div"),pageInfo=element("div"),pageTitle=element("strong"),pageCount=element("span"),previous=iconButton("back","Previous section"),next=iconButton("next","Next section"),actions=element("div"),center=element("div"),theme=iconButton("sun","Light theme"),focus=iconButton("focus","Focus reading");
 drawer.className="sc-compat-drawer";drawer.setAttribute("aria-label","Reader controls");drawer.setAttribute("data-open","false");handle.className="sc-compat-handle";handle.type="button";handle.setAttribute("aria-expanded","false");handle.setAttribute("aria-label","Open Reader controls");handle.setAttribute("aria-controls","sc-compat-drawer-body");grip.className="sc-compat-grip";handle.appendChild(grip);drawer.appendChild(handle);
 drawerBody.className="sc-compat-drawer-body";drawerBody.id="sc-compat-drawer-body";drawerBody.setAttribute("aria-hidden","true");pages.className="sc-compat-pages";pageInfo.className="sc-compat-page-info";pageInfo.appendChild(pageTitle);pageInfo.appendChild(pageCount);pages.appendChild(previous);pages.appendChild(pageInfo);pages.appendChild(next);drawerBody.appendChild(pages);
 actions.className="sc-compat-actions";center.className="sc-compat-center";center.appendChild(theme);center.appendChild(typeControls);center.appendChild(focus);actions.appendChild(contents);actions.appendChild(center);actions.appendChild(reference);drawerBody.appendChild(actions);drawer.appendChild(drawerBody);shell.appendChild(drawer);root.appendChild(shell);
 contents.setAttribute("aria-controls",left.panel.id);reference.setAttribute("aria-controls",right.panel.id);
 type Entry={label:string;target:CompatTarget;chapter:string;chapterNumber:number};
 let sections:Entry[]=[],entities:Entry[]=[],currentRefs:Entry[]=[],pageAnchors:{label:string;node:HTMLElement}[]=[],saved=new Set<string>(),indexReady=false,loaded=false,indexMode=false,panel:"left"|"right"|null=null,drawerOpen=false,light=false,focused=false;
 let readerTitle="",pageName="";
 const key=(value:CompatTarget)=>JSON.stringify(value);
 const findIndex=()=>sections.findIndex(entry=>key(entry.target)===key(target));
 function setPanel(value:"left"|"right"|null){panel=value;shell.setAttribute("data-panel",value||"none");left.panel.setAttribute("aria-hidden",String(value!=="left"));right.panel.setAttribute("aria-hidden",String(value!=="right"));contents.setAttribute("aria-expanded",String(value==="left"));reference.setAttribute("aria-expanded",String(value==="right"));if(value==="left")updateToc();if(value==="right")updateReferences();}
 function setDrawer(open:boolean){drawerOpen=open;drawer.classList.remove("dragging");drawer.setAttribute("data-open",String(open));drawer.style.transform="";handle.setAttribute("aria-expanded",String(open));handle.setAttribute("aria-label",open?"Close Reader controls":"Open Reader controls");drawerBody.setAttribute("aria-hidden",String(!open));}
 function applyTheme(){document.documentElement.setAttribute("data-reader-theme",light?"light":"dark");theme.textContent="";theme.appendChild(glyph(light?"moon":"sun"));theme.setAttribute("aria-label",light?"Dark theme":"Light theme");theme.title=light?"Dark theme":"Light theme";theme.setAttribute("aria-pressed",String(light));}
 try{light=localStorage.getItem("sc-compat-reader-theme")==="light"}catch{}applyTheme();
 theme.addEventListener("click",()=>{light=!light;applyTheme();try{localStorage.setItem("sc-compat-reader-theme",light?"light":"dark")}catch{}});
 focus.addEventListener("click",()=>{focused=!focused;focus.setAttribute("aria-pressed",String(focused));shell.setAttribute("data-focus",String(focused));if(focused){setPanel(null);setDrawer(false);}});
 scrim.addEventListener("click",()=>setPanel(null));contents.addEventListener("click",()=>{if(!authorized())return;focused=false;shell.setAttribute("data-focus","false");focus.setAttribute("aria-pressed","false");setPanel(panel==="left"?null:"left");setDrawer(false)});reference.addEventListener("click",()=>{if(!authorized())return;focused=false;shell.setAttribute("data-focus","false");focus.setAttribute("aria-pressed","false");setPanel(panel==="right"?null:"right");setDrawer(false)});
 query.addEventListener("input",updateToc);chapters.addEventListener("click",()=>{indexMode=false;query.value="";updateToc()});bookmarks.addEventListener("click",()=>{indexMode=true;query.value="";updateToc()});
 bookmark.addEventListener("click",()=>{if(!authorized()||target.kind!=="section"||!loaded)return;const id=key(target);if(saved.has(id))saved.delete(id);else if(saved.size<128)saved.add(id);updateToc();controls()});
 function row(entry:Entry){const b=element("button",entry.label);b.type="button";b.className="sc-compat-row";if(key(entry.target)===key(target))b.setAttribute("aria-current","page");if(saved.has(key(entry.target)))b.appendChild(glyph("bookmark"));b.addEventListener("click",()=>{if(!authorized())return;setPanel(null);void navigate(entry.target)});return b;}
 function updateToc(){toc.textContent="";chapters.setAttribute("aria-pressed",String(!indexMode));bookmarks.setAttribute("aria-pressed",String(indexMode));bookmarks.textContent="Bookmarks ("+saved.size+")";if(!authorized())return;const q=query.value.trim().toLowerCase();let last=-1;for(const entry of sections){if(indexMode&&!saved.has(key(entry.target))||q&&(entry.label+" "+entry.chapter).toLowerCase().indexOf(q)<0)continue;if(last!==entry.chapterNumber){last=entry.chapterNumber;const h=element("h3",String(last)+ " · "+entry.chapter);toc.appendChild(h);}toc.appendChild(row(entry));}if(!toc.firstChild)toc.appendChild(element("p",indexReady?"No matching sections.":"Opening contents…"));}
 function updateReferences(){right.content.textContent="";if(!authorized())return;for(const anchor of pageAnchors){const b=element("button",anchor.label);b.type="button";b.className="sc-compat-row";b.addEventListener("click",()=>{if(!authorized())return;setPanel(null);anchor.node.scrollIntoView(true);window.scrollBy(0,-90)});right.content.appendChild(b);}right.content.appendChild(element("h3","References"));const list=currentRefs.length?currentRefs:entities;for(const entry of list)right.content.appendChild(row(entry));if(!list.length)right.content.appendChild(element("p","No references."));if(currentRefs.length&&entities.length>currentRefs.length){right.content.appendChild(element("h3","All references"));for(const entry of entities)right.content.appendChild(row(entry));}if(target.kind==="entity"&&historyStack.length)right.content.insertBefore(back,right.content.firstChild);}
 function readIndex(nodes:CompatNode[]){sections=[];entities=[];let chapter="",chapterNumber=0;function textOf(n:CompatNode):string{return n.kind==="text"?n.text:n.kind==="jump"?n.label:n.kind==="element"?n.children.map(textOf).join(""):"";}function walk(n:CompatNode){if(n.kind==="jump"){const entry={label:n.label,target:n.target,chapter,chapterNumber};if(n.target.kind==="section")sections.push(entry);else if(n.target.kind==="entity")entities.push(entry);}else if(n.kind==="element")n.children.forEach(walk);}for(const n of nodes){if(n.kind==="element"&&n.tag==="h2"){chapter=textOf(n);chapterNumber++;}else if(n.kind==="element"&&n.tag==="ul")walk(n);}indexReady=true;}
 function step(delta:number){if(!authorized()||!loaded)return;const i=findIndex(),entry=i>=0?sections[i+delta]:undefined;if(entry){setDrawer(false);setPanel(null);void navigate(entry.target);}}
 previous.addEventListener("click",()=>step(-1));previousDoc.addEventListener("click",()=>step(-1));next.addEventListener("click",()=>step(1));nextDoc.addEventListener("click",()=>step(1));
 let drag:{y:number;last:number;open:boolean;moved:boolean}|null=null,ignoreClick=false;
 function dragStart(y:number){if(drag||!authorized())return;drag={y,last:y,open:drawerOpen,moved:false};}
 function dragMove(y:number){if(!drag)return;drag.last=y;const d=y-drag.y;if(Math.abs(d)>6)drag.moved=true;if(!drag.moved)return;drawer.classList.add("dragging");const max=Math.max(0,drawer.offsetHeight-44);drawer.style.transform="translateY("+Math.max(0,Math.min(max,(drag.open?0:max)+d))+"px)";}
 function dragEnd(cancel:boolean){if(!drag)return false;const d=drag;drag=null;const diff=d.last-d.y;setDrawer(cancel?d.open:diff<-30?true:diff>30?false:d.open);return d.moved;}
 handle.addEventListener("touchstart",e=>{if(e.touches.length===1)dragStart(e.touches[0]!.clientY)},{passive:true});handle.addEventListener("touchmove",e=>{if(!drag)return;if(e.cancelable)e.preventDefault();if(e.touches.length===1)dragMove(e.touches[0]!.clientY);else dragEnd(true)},{passive:false});handle.addEventListener("touchend",e=>{if(!drag)return;if(e.cancelable)e.preventDefault();if(e.changedTouches.length)dragMove(e.changedTouches[0]!.clientY);if(!dragEnd(false))setDrawer(!drawerOpen)},{passive:false});handle.addEventListener("touchcancel",()=>dragEnd(true));
 handle.addEventListener("mousedown",e=>{if(e.button===0)dragStart(e.clientY)});window.addEventListener("mousemove",e=>{if(drag)dragMove(e.clientY)});window.addEventListener("mouseup",()=>{if(drag)ignoreClick=dragEnd(false)});handle.addEventListener("click",()=>{if(ignoreClick){ignoreClick=false;return;}if(authorized())setDrawer(!drawerOpen)});
 let swipe:{x:number;y:number;dx:number;mode:number;ticket:number}|null=null;
 function excluded(el:EventTarget|null){let node=el instanceof Element?el:null;while(node&&node!==doc){if(/^(BUTTON|INPUT|A|TEXTAREA|TABLE|PRE|CODE)$/.test(node.tagName)||node.classList.contains("sc-compat-table-scroll"))return true;node=node.parentElement;}return false;}
 function resetSwipe(){swipe=null;doc.classList.remove("swiping");doc.style.transform="";}
 doc.addEventListener("touchstart",e=>{if(e.touches.length===1&&authorized()&&loaded&&!panel&&!excluded(e.target)){const t=e.touches[0]!;if(t.clientX<24||t.clientX>window.innerWidth-24)return;swipe={x:t.clientX,y:t.clientY,dx:0,mode:0,ticket:pageTicket};}},{passive:true});
 doc.addEventListener("touchmove",e=>{if(!swipe)return;if(e.touches.length!==1){resetSwipe();return;}const t=e.touches[0]!,dx=t.clientX-swipe.x,dy=t.clientY-swipe.y;swipe.dx=dx;if(!swipe.mode&&Math.max(Math.abs(dx),Math.abs(dy))>10)swipe.mode=Math.abs(dx)>Math.abs(dy)*1.35?1:2;if(swipe.mode!==1)return;if(e.cancelable)e.preventDefault();doc.classList.add("swiping");const i=findIndex(),valid=i>=0&&!!sections[i+(dx<0?1:-1)];doc.style.transform="translateX("+Math.max(-180,Math.min(180,dx*(valid?.55:.15)))+"px)";},{passive:false});
 doc.addEventListener("touchend",e=>{if(!swipe)return;const g=swipe;const dx=e.changedTouches.length?e.changedTouches[0]!.clientX-g.x:g.dx;resetSwipe();if(g.mode===1&&g.ticket===pageTicket&&Math.abs(dx)>64&&authorized()){if(e.cancelable)e.preventDefault();step(dx<0?1:-1);}},{passive:false});doc.addEventListener("touchcancel",resetSwipe);
 window.addEventListener("keydown",e=>{if(e.key==="Escape"){if(panel)setPanel(null);else if(drawerOpen)setDrawer(false);}});
 let readingSize=18;
 function resizeReading(delta:number){readingSize=Math.max(16,Math.min(26,readingSize+delta));body.style.fontSize=readingSize+"px";sizeLabel.textContent=String(readingSize);smaller.disabled=readingSize<=16;larger.disabled=readingSize>=26;}
 smaller.addEventListener("click",()=>resizeReading(-1));larger.addEventListener("click",()=>resizeReading(1));
 let guest:LanGuest|null=null,identity:AdventureIdentity|null=null,sessionId:string|null=null,leaseUntil=0,lastToken=0,stopped=false,suspended=false,authEpoch=0,imagesPending=0,polling=false,connecting=false,terminal=false,connectTicket=0,pageTicket=0,attempt=0,target:CompatTarget=outline,historyStack:CompatTarget[]=[];
 let timer:ReturnType<typeof setTimeout>|undefined,retryTimer:ReturnType<typeof setTimeout>|undefined,controller:AbortController|null=null,detach:(()=>void)|null=null;
 let pendingInvite:{token:string;proof:string}|null=null;
 const urls=new Set<string>();
 const active=()=>!stopped&&!suspended&&!terminal&&!document.hidden&&navigator.onLine!==false;
 const authorized=()=>active()&&!!guest&&!guest.isClosed()&&!!identity&&Date.now()<leaseUntil;
 function controls(){const ok=authorized(),i=findIndex(),hasPage=ok&&loaded;drawer.hidden=!ok;contents.disabled=!ok;reference.disabled=!hasPage;back.disabled=!ok||historyStack.length===0;previous.disabled=previousDoc.disabled=!hasPage||i<=0;next.disabled=nextDoc.disabled=!hasPage||i<0||i>=sections.length-1;bookmark.disabled=!hasPage||target.kind!=="section";bookmark.setAttribute("aria-pressed",String(hasPage&&saved.has(key(target))));docHead.hidden=progress.hidden=footer.hidden=!hasPage;crumb.textContent=hasPage?(i>=0?"Chapter "+sections[i]!.chapterNumber+" › "+sections[i]!.chapter:"Reference"):"";progressText.textContent=hasPage&&i>=0?"Section "+(i+1)+" of "+sections.length:"";track.hidden=i<0;fill.style.width=i>=0?((i+1)/sections.length*100)+"%":"0";pageTitle.textContent=ok?pageName||"Opening page…":"";pageCount.textContent=hasPage?progressText.textContent:"";previousDoc.textContent=i>0?sections[i-1]!.label:"Previous";nextDoc.textContent=i>=0&&i<sections.length-1?sections[i+1]!.label:"Next";head.setAttribute("data-connected",ok?"true":"false");leave.disabled=!guest||guest.isClosed()||connecting;reconnect.disabled=connecting||(!sessionId&&!pendingInvite);join.disabled=connecting;joinBox.hidden=!!guest&&!guest.isClosed()&&ok;}
 function clearPage(){pageTicket++;loaded=false;pageName="";currentRefs=[];pageAnchors=[];right.content.textContent="";resetSwipe();title.textContent="";body.textContent="";doc.removeAttribute("data-page");for(const url of urls)URL.revokeObjectURL(url);urls.clear();controls();}
 function fence(message:string){authEpoch++;leaseUntil=0;identity=null;sections=[];entities=[];indexReady=false;readerTitle="";brand.textContent="Reader";saved.clear();query.value="";toc.textContent="";setPanel(null);drag=null;setDrawer(false);clearPage();status.textContent=message;controls();}
 function clearTimers(){clearTimeout(timer);clearTimeout(retryTimer);timer=undefined;retryTimer=undefined;}
 function schedule(){clearTimeout(timer);if(active()&&guest&&!guest.isClosed())timer=setTimeout(()=>void poll(),1800);}
 function scheduleReconnect(){if(!active()||!sessionId||!hasTableResume(sessionId)||connecting||attempt>=8)return;clearTimeout(retryTimer);const ms=Math.min(30000,1000*Math.pow(2,attempt++));retryTimer=setTimeout(()=>void connect(),ms);}
 function render(nodes:CompatNode[],container:HTMLElement,request:CompatRequest,g:LanGuest,ticket:number){
  for(const node of nodes){
   if(node.kind==="text"){container.appendChild(document.createTextNode(node.text));continue;}
   if(node.kind==="element"){const e=element(node.tag);render(node.children,e,request,g,ticket);if(node.tag==="aside"){const heading=e.firstElementChild,kind=(heading?.textContent||"").split(" · ")[0]||"";if(["read-aloud","dm-note","check","encounter","secret","handout"].includes(kind)){e.setAttribute("data-semantic",kind);const names:Record<string,string>={"read-aloud":"Read aloud","dm-note":"Master only",check:"Ability check",encounter:"Encounter",secret:"Secret",handout:"Handout"};if(heading)heading.textContent=names[kind]+(kind!=="dm-note"&&(heading.textContent||"").indexOf("Master only")>=0?" · Master only":"");} }if(node.tag==="table"){const wrapper=element("div");wrapper.className="sc-compat-table-scroll";wrapper.appendChild(e);container.appendChild(wrapper);}else container.appendChild(e);continue;}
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
  clearPage();const ticket=pageTicket;title.textContent="Opening page…";
  const valid=()=>ticket===pageTicket&&guest===g&&authorized()&&!!identity&&sameCompatIdentity(identity,id);
  try{
   if(!indexReady){const req={identity:{...id},target:outline};const index=checkedCompatView(await g.readReaderCompat(req),req);if(!valid())return;readIndex(index.nodes);readerTitle=index.title;brand.textContent=readerTitle;if(target.kind==="outline"&&sections.length)target=sections[0]!.target;updateToc();}
   const request={identity:{...id},target};const raw=await g.readReaderCompat(request),view=checkedCompatView(raw,request);
   if(!valid())return;
   const content=element("div");render(view.nodes,content,request,g,ticket);
   // Derive contextual references from the validated page only, never from imported HTML.
   function collect(n:CompatNode){if(n.kind==="jump"&&n.target.kind==="entity"){if(!currentRefs.some(e=>key(e.target)===key(n.target)))currentRefs.push({label:n.label,target:n.target,chapter:"",chapterNumber:0});}else if(n.kind==="element")n.children.forEach(collect);}
   view.nodes.forEach(collect);title.textContent=view.title;pageName=view.title;doc.setAttribute("data-page",view.target.kind);body.textContent="";body.appendChild(content);pageAnchors=[{label:"Overview",node:title}];const nodes=content.querySelectorAll("h2,h3,aside");for(let i=0;i<nodes.length;i++){const node=nodes[i] as HTMLElement;const label=node.tagName==="ASIDE"?node.firstElementChild?.textContent:node.textContent;if(label)pageAnchors.push({label,node});}
   loaded=true;updateToc();updateReferences();window.scrollTo(0,0);
   doc.classList.remove("arriving");void doc.offsetWidth;doc.classList.add("arriving");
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
   const changed=!identity||!sameCompatIdentity(identity,result.snapshot.adventure);if(identity&&changed){fence("Opening updated adventure…");target=outline;historyStack=[];}identity=result.snapshot.adventure;leaseUntil=Date.now()+8000;attempt=0;status.textContent="Connected";controls();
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
 back.addEventListener("click",()=>{if(!authorized())return;const p=historyStack.pop();if(p){setPanel(null);target=p;void loadPage();}});reconnect.addEventListener("click",()=>{if(!terminal){attempt=0;if(authorized())void loadPage();else wake();}else status.textContent="Access ended. Use the current private Reader link."});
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
