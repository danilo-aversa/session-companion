import {test,expect} from "@playwright/test";
import {writeFile,readFile} from "node:fs/promises";
import {original,longTitle} from "./fixtures.mjs";
import {textContrast} from "./appearance-oracle.mjs";

const views=[["desktop",1440,900],["tablet",820,1180],["phone",390,844]];
const nav=p=>p.getByRole("navigation",{name:"Main navigation"});
const prefs=p=>nav(p).getByRole("button",{name:"Preferences",exact:true});
const library=async p=>{await p.evaluate(()=>{location.hash="#/library";});};
const storage=async p=>{await p.getByRole("navigation",{name:"Preference categories"}).getByRole("button",{name:"Storage",exact:true}).click();await expect(restore(p)).toBeEnabled();};
const detail=p=>p.getByRole("article",{name:"Adventure detail"});
const list=p=>p.getByRole("region",{name:"Adventures",exact:true});
const file=p=>p.getByLabel("Adventure manifest (JSON)",{exact:true});
const restore=p=>p.getByLabel("Restore backup (JSON)",{exact:true});
const ready=p=>expect(p.locator("main")).toHaveAttribute("aria-busy","false");
const upload=(input,value,name="qa-minimal.json")=>input.setInputFiles({name,mimeType:"application/json",buffer:Buffer.from(JSON.stringify(value))});
const icon=(p,name)=>p.getByRole("button",{name,exact:true});

async function renderedButton(button){
  return button.evaluate(e=>{
    const style=getComputedStyle(e),r=e.getBoundingClientRect(),svg=e.querySelector("svg");
    const layers=[];
    for(let p=e;p;p=p.parentElement){
      const s=getComputedStyle(p);layers.push({background:s.backgroundColor,complex:s.backgroundImage!=="none",group:Number(s.opacity)<.999999||s.filter!=="none"||s.mixBlendMode!=="normal"});
    }
    const visibleText=[];
    for(const n of e.childNodes)if(n.nodeType===Node.TEXT_NODE&&n.textContent.trim()){
      const range=document.createRange();range.selectNodeContents(n);
      if([...range.getClientRects()].some(x=>x.width>0&&x.height>0))visibleText.push(n.textContent.trim());
    }
    // A visually hidden accessible label is allowed, but visible nested label text is not.
    for(const child of e.querySelectorAll("*")){
      if(child.closest("svg,[role=tooltip],[aria-hidden=true]"))continue;
      const s=getComputedStyle(child),b=child.getBoundingClientRect();
      if(b.width<=1||b.height<=1||s.display==="none"||s.visibility==="hidden"||Number(s.opacity)===0)continue;
      for(const n of child.childNodes)if(n.nodeType===Node.TEXT_NODE&&n.textContent.trim())visibleText.push(n.textContent.trim());
    }
    return {name:e.getAttribute("aria-label"),title:e.getAttribute("title"),visibleText,width:r.width,height:r.height,tag:e.tagName,
      svg:svg?{hidden:svg.getAttribute("aria-hidden"),focusable:svg.getAttribute("focusable"),pointer:getComputedStyle(svg).pointerEvents,color:getComputedStyle(svg).color,w:svg.getBoundingClientRect().width,h:svg.getBoundingClientRect().height}:null,
      focusVisible:e.matches(":focus-visible"),outline:style.outlineStyle,outlineWidth:parseFloat(style.outlineWidth),outlineColor:style.outlineColor,layers};
  });
}
async function stateMetrics(page){
  return page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const main=document.querySelector("main"),theme=document.querySelector(".sc-theme"),modal=document.querySelector("dialog[open]");
    const visible=e=>{const s=getComputedStyle(e),b=e.getBoundingClientRect();return b.width>0&&b.height>0&&s.visibility==="visible"&&s.display!=="none"&&Number(s.opacity)>0;};
    const headings=[...(modal??main).querySelectorAll("h1,h2,h3")].filter(visible).map(e=>({level:e.tagName,text:e.textContent.trim(),size:parseFloat(getComputedStyle(e).fontSize)}));
    const controls=[...theme.querySelectorAll("button:not(:disabled),input[type=file]:not(:disabled)")].filter(e=>visible(e)&&(!modal||modal.contains(e))).map(e=>{
      const r=e.getBoundingClientRect();return {name:e.getAttribute("aria-label")??e.textContent.trim()??"",w:r.width,h:r.height};
    });
    const ornaments=[...theme.querySelectorAll("svg")].filter(e=>!e.closest("button")&&visible(e)).map(e=>{
      const s=getComputedStyle(e),r=e.getBoundingClientRect();return {className:e.getAttribute("class"),hidden:e.getAttribute("aria-hidden"),focusable:e.getAttribute("focusable"),pointer:s.pointerEvents,opacity:s.opacity,width:r.width,height:r.height,position:s.position,external:!!e.querySelector("image,use[href]:not([href^='#']),use[xlink\\:href]:not([xlink\\:href^='#'])")};
    });
    const navButtons=[...theme.querySelectorAll("nav button")].map(e=>{const r=e.getBoundingClientRect();return {name:e.getAttribute("aria-label")??e.textContent.trim(),x:r.x,y:r.y,w:r.width,h:r.height};});
    return {theme:theme.getAttribute("data-theme"),width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,documentHeight:document.documentElement.scrollHeight,mainText:main.innerText,headings,controls,ornaments,navButtons,active:document.activeElement?.outerHTML.slice(0,250)};
  });
}
for(const [viewport,width,height] of views)for(const theme of ["light","dark"]){
  test("F08-MINIMAL "+viewport+" "+theme+" accessible icon actions, concise hierarchy, retained risk information",async({page},info)=>{
    const evidence={candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",browser:info.project.name,viewport,theme,states:[],icons:[],failures:[],review:[]};
    const errors=[];page.on("pageerror",e=>errors.push(String(e)));
    const soft=(condition,reason)=>{if(!condition)evidence.failures.push(reason);};
    async function record(state){
      await ready(page);
      const m=await stateMetrics(page);
      soft(m.theme===theme,state+": wrong theme");
      soft(m.documentWidth<=width+1,state+": horizontal overflow");
      for(const c of m.controls)soft(c.w>=44&&c.h>=44,state+": undersized control "+c.name);
      for(const a of m.ornaments)soft(a.hidden==="true"&&a.focusable==="false"&&a.pointer==="none"&&!a.external,state+": decoration is accessible, interactive, or external "+a.className);
      soft(m.ornaments.some(a=>a.className==="sc-drafting-field"&&Number(a.opacity)>0&&Number(a.opacity)<=.15),state+": missing or overpowering geometric background");
      if(m.navButtons.length===2)soft(Math.abs(m.navButtons[0].y-m.navButtons[1].y)<=2,state+": nav buttons not aligned on same row");
      evidence.states.push({state,...m});
      const path=info.outputPath(state+".png");
      await page.screenshot({path,fullPage:true,animations:"disabled",scale:"css"});
      await info.attach(state+".png",{path,contentType:"image/png"});
    }
    async function verifyIcon(button,name){
      await expect(button).toHaveCount(1);await expect(button).toBeEnabled();
      await expect(button).toHaveAccessibleName(name);
      await expect(button).toHaveAttribute("aria-label",name);
      await expect(button).toHaveAttribute("title",name);
      // Capture the non-hover state before inspecting tooltip and focus.
      await page.mouse.move(0,0);
      const before=await renderedButton(button);
      soft(before.tag==="BUTTON"&&before.visibleText.length===0,name+": expected icon-only native button");
      soft(before.width>=44&&before.height>=44,name+": icon target below 44px");
      soft(!!before.svg&&before.svg.hidden==="true"&&before.svg.focusable==="false"&&before.svg.pointer==="none"&&before.svg.w>=16&&before.svg.h>=16,name+": missing or inaccessible decorative glyph");
      if(before.svg){
        const result=textContrast({color:before.svg.color,layers:before.layers,fontSize:24,fontWeight:700});
        if(result.status==="FAIL")evidence.failures.push({name,reason:"glyph contrast below 3:1",...result});
        if(result.status==="REVIEW")evidence.review.push({name,reason:"complex glyph background",...result});
      }
      // A keyboard modality focus must expose the same action without hover.
      await page.keyboard.press("Tab");await button.focus();await expect(button).toBeFocused();
      const focused=await renderedButton(button);
      soft(focused.focusVisible&&focused.outline!=="none"&&focused.outlineWidth>=2,name+": keyboard focus indicator missing");
      // A visible custom tooltip is specified, not merely a title fallback.
      // Test its actual accessibility-independent text and geometry while focused.
      // The published primitive uses a CSS generated keyboard tooltip and
      // native title for mouse hover. Verify actual generated paint, not a
      // fictitious DOM tooltip or the title attribute alone.
      const tip=await button.evaluate(e=>{
        const s=getComputedStyle(e,"::after"),r=e.getBoundingClientRect();
        // Firefox preserves attr(aria-label) in the computed CSS serialization.
        // Resolve only the declared attribute expression; any other expression
        // or missing label still fails the original name/paint/geometry checks.
        const rawContent=s.content;
        const text=rawContent==="attr(aria-label)"?(e.getAttribute("aria-label")??""):rawContent.replace(/^["']|["']$/g,"");
        const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
        ctx.font=s.fontWeight+" "+s.fontSize+" "+s.fontFamily;
        const w=ctx.measureText(text).width+parseFloat(s.paddingLeft)+parseFloat(s.paddingRight);
        const h=parseFloat(s.lineHeight)+parseFloat(s.paddingTop)+parseFloat(s.paddingBottom);
        // Current contract: position absolute, right-aligned, below the button.
        const right=r.right-parseFloat(getComputedStyle(e).borderRightWidth)-parseFloat(s.right);
        const top=r.top+parseFloat(getComputedStyle(e).borderTopWidth)+parseFloat(s.top);
        const rect={left:right-w,right,top,bottom:top+h};
        const clipped=[];
        for(let p=e.parentElement;p;p=p.parentElement){
          const cs=getComputedStyle(p),b=p.getBoundingClientRect();
          if(/hidden|clip|auto|scroll/.test(cs.overflowX)&&(rect.left<b.left-1||rect.right>b.right+1))clipped.push(p.className+":x");
          if(/hidden|clip|auto|scroll/.test(cs.overflowY)&&(rect.top<b.top-1||rect.bottom>b.bottom+1))clipped.push(p.className+":y");
        }
        return {text,rawContent,display:s.display,visibility:s.visibility,opacity:s.opacity,position:s.position,rect,clipped,color:s.color,background:s.backgroundColor,fontSize:parseFloat(s.fontSize),fontWeight:Number(s.fontWeight),pointer:s.pointerEvents};
      });
      evidence.icons.push({name,before,focused,tip});
      soft(tip.text===name&&tip.display!=="none"&&tip.visibility==="visible"&&Number(tip.opacity)>.5&&tip.position==="absolute",name+": missing visible keyboard tooltip");
      soft(tip.rect.left>=-1&&tip.rect.right<=width+1&&tip.clipped.length===0,name+": keyboard tooltip clipped or outside viewport "+JSON.stringify(tip));
      const contrast=textContrast({color:tip.color,layers:[{background:tip.background,complex:false,group:false}],fontSize:tip.fontSize,fontWeight:tip.fontWeight});
      if(contrast.status!=="PASS")evidence.failures.push({name,reason:"keyboard tooltip text contrast",...contrast});
      const path=info.outputPath("focus-"+name.toLowerCase().replace(/ /g,"-")+".png");
      await page.screenshot({path,fullPage:false,animations:"disabled",scale:"css"});
      await info.attach("focus-"+name+".png",{path,contentType:"image/png"});
    }
    try{
      await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:"reduce"});
      await page.goto("./?storage=browser-diagnostic#/library");await ready(page);await expect(file(page)).toBeEnabled();
      if(theme==="dark"){await prefs(page).click();await icon(page,"Slate · Dark").click();await library(page);}
      await expect(page.locator("footer")).toContainText("Offline assets ready");
      await expect(page.getByRole("heading",{level:1,name:"Legacy library",exact:true})).toHaveCount(1);
      await expect(page.getByText("Your library is empty.",{exact:true})).toHaveCount(1);
      await expect(page.getByRole("heading",{name:"Start your library",exact:true})).toHaveCount(0);
      await expect(page.locator(".sc-eyebrow,.sc-intro")).toHaveCount(0);
      await expect(page.getByText(/Full Reader, maps, character sheets and live sessions are not available yet/)).toHaveCount(0);
      await expect(page.getByText("Offline assets ready",{exact:true})).toHaveCount(1);
      await record("empty");
      await verifyIcon(prefs(page),"Preferences");await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#\/settings$/);await expect(page.getByRole("heading",{level:1,name:"Preferences",exact:true})).toBeFocused();
      await storage(page);
      const backup=icon(page,"Export backup");
      await expect(backup).toHaveText("Export backup");
      await expect(restore(page)).toBeEnabled();
      await expect(page.getByText("Offline assets ready",{exact:true})).toHaveCount(1);
      await expect(page.getByText("Application assets are ready for offline use.",{exact:true})).toHaveCount(0);
      await expect(page.getByText(/browser storage.*(?:clear|evict)|browser may clear|browser can clear|browser data.*clear/i)).toBeVisible();
      await record("settings");
      await library(page);await expect(file(page)).toBeEnabled();
      await upload(file(page),longTitle);await expect(detail(page).getByRole("heading",{name:longTitle.title,exact:true})).toBeVisible();
      await expect(detail(page)).toContainText(longTitle.id);
      await expect(detail(page).getByText(longTitle.summary,{exact:true})).toBeVisible();
      await record("detail");
      const deletion=detail(page).getByRole("button",{name:"Delete adventure",exact:true});
      await verifyIcon(deletion,"Delete adventure");await page.keyboard.press("Space");
      const dialog=page.getByRole("dialog",{name:"Delete adventure?"});
      await expect(dialog.getByRole("button",{name:"Cancel",exact:true})).toBeFocused();
      await expect(dialog.getByRole("button",{name:"Delete adventure",exact:true})).toHaveText("Delete adventure");
      await expect(dialog.getByText("ID: "+longTitle.id,{exact:true})).toBeInViewport();
      await expect(dialog.getByText("This cannot be undone without a backup.",{exact:true})).toBeInViewport();
      await record("delete-confirm");
      await page.keyboard.press("Escape");await expect(dialog).toHaveCount(0);await expect(deletion).toBeFocused();
      await expect(detail(page).getByRole("heading",{name:longTitle.title,exact:true})).toBeVisible();
      const exportButton=icon(page,"Export backup");
      await verifyIcon(exportButton,"Export backup");
      const download=page.waitForEvent("download");await page.keyboard.press("Enter");
      const saved=await download;expect(await saved.failure()).toBeNull();
      const target=info.outputPath("actual-backup.json");await saved.saveAs(target);
      const exported=JSON.parse(await readFile(target,"utf8"));
      expect(exported.adventures).toEqual([longTitle]);
      await prefs(page).click();await storage(page);
      await upload(restore(page),{schemaVersion:1,kind:"session-companion-backup",adventures:[original]},"qa-restore.json");
      const replace=page.getByRole("dialog",{name:"Replace local library?"});
      await expect(replace.getByRole("button",{name:"Cancel",exact:true})).toBeFocused();
      await expect(replace.getByRole("button",{name:"Restore backup",exact:true})).toHaveText("Restore backup");
      await expect(replace).toContainText(/replaces every existing adventure|replaces the entire library/i);
      await record("restore-confirm");
      await page.keyboard.press("Escape");await expect(replace).toHaveCount(0);
      await library(page);await list(page).getByRole("button",{name:new RegExp(longTitle.title)}).click();
      await expect(detail(page).getByRole("heading",{name:longTitle.title,exact:true})).toBeVisible();
      await page.reload();await expect(detail(page).getByRole("heading",{name:longTitle.title,exact:true})).toBeVisible();
      await expect(page.locator(".sc-theme")).toHaveAttribute("data-theme",theme);
      soft(errors.length===0,"Unhandled runtime errors: "+errors.join("; "));
      expect(evidence.failures,"Minimal layout/accessibility violations").toEqual([]);
    }finally{
      evidence.errors=errors;const path=info.outputPath("minimal-appearance-evidence.json");
      await writeFile(path,JSON.stringify(evidence,null,2));await info.attach("minimal-appearance-evidence.json",{path,contentType:"application/json"});
      console.log("QA_MINIMAL "+JSON.stringify({candidate:evidence.candidate,browser:evidence.browser,viewport,theme,states:evidence.states.map(s=>({state:s.state,height:s.documentHeight,headings:s.headings.length,textChars:s.mainText.length})),icons:evidence.icons.map(i=>i.name),failures:evidence.failures,review:evidence.review}));
    }
  });
}
