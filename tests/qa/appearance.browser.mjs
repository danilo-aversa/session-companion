import {test,expect} from "@playwright/test";
import {writeFile} from "node:fs/promises";
import {original,longTitle} from "./fixtures.mjs";
import {textContrast,motionBudget} from "./appearance-oracle.mjs";

const viewports=[["desktop",1440,900],["tablet",820,1180],["phone",390,844]];
const nav=(p,name)=>p.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name,exact:true});
const input=p=>p.getByLabel("Adventure manifest (JSON)",{exact:true});
const detail=p=>p.getByRole("article",{name:"Adventure detail"});
const upload=(p,value)=>input(p).setInputFiles({name:"qa-appearance.json",mimeType:"application/json",buffer:Buffer.from(value)});
const ready=p=>expect(p.locator("main")).toHaveAttribute("aria-busy","false");
async function sample(page){
  return page.evaluate(()=>{
    const theme=document.querySelector(".sc-theme");
    if(!theme)throw Error("Application theme root missing");
    const modal=document.querySelector("dialog[open]");
    const visible=e=>{
      const s=getComputedStyle(e),r=e.getBoundingClientRect();
      return r.width>0&&r.height>0&&s.display!=="none"&&s.visibility==="visible"&&Number(s.opacity)>0;
    };
    const texts=[],effects=[],controls=[],boundaries=[],art=[];
    const elements=[theme,...theme.querySelectorAll("*")].filter(visible);
    const groupEffect=s=>Number(s.opacity)<.999999||s.filter!=="none"||s.mixBlendMode!=="normal"||(s.backdropFilter&&s.backdropFilter!=="none");
    const describe=e=>e.tagName.toLowerCase()+"."+String(e.className?.baseVal??e.className??"").split(/\s+/).filter(Boolean).join(".");
    const paintLayers=e=>{
      const layers=[];
      for(let p=e;p;p=p.parentElement){
        const s=getComputedStyle(p);
        layers.push({background:s.backgroundColor,complex:s.backgroundImage!=="none",group:!!groupEffect(s)});
      }
      return layers;
    };
    for(const e of elements){
      const style=getComputedStyle(e),label=describe(e);
      const muted=!!e.closest(":disabled,[aria-disabled=true]");
      if(e.matches("svg")&&!e.parentElement.closest("svg"))art.push({label,hidden:e.getAttribute("aria-hidden"),focusable:e.getAttribute("focusable"),pointerEvents:style.pointerEvents});
      if(!muted&&(!modal||modal.contains(e))&&!e.closest('[aria-hidden=true]')){
        const text=[...e.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent.trim()).filter(Boolean).join(" ");
        if(text){
          const layers=paintLayers(e);
          texts.push({label,text:text.slice(0,100),color:style.color,fontSize:parseFloat(style.fontSize),fontWeight:Number(style.fontWeight),layers,textShadow:style.textShadow});
        }
      }
      if(e.matches("button:not(:disabled),input[type=file]:not(:disabled)")&&(!modal||modal.contains(e))){
        const r=e.getBoundingClientRect(),outside=paintLayers(e.parentElement);
        const lineTops=[];if(e.closest("nav"))for(const n of e.childNodes){if(n.nodeType!==Node.TEXT_NODE||!n.textContent.trim())continue;const range=document.createRange();range.selectNodeContents(n);for(const rect of range.getClientRects())if(rect.width>0)lineTops.push(Math.round(rect.top));}
        const focusVisible=e.matches(":focus-visible");
        const ariaLabel=e.getAttribute("aria-label"),title=e.getAttribute("title");
        controls.push({label,text:e.textContent.trim().slice(0,80),width:r.width,height:r.height,outline:style.outlineStyle,outlineWidth:style.outlineWidth,outlineColor:style.outlineColor,background:style.backgroundColor,ariaLabel,title,navLabelLines:e.closest("nav")?new Set(lineTops).size:null,focusVisible,focused:document.activeElement===e});
        // Inputs retain a visible boundary. Borderless buttons are identified
        // by their meaningful rendered text/glyph, while focus is tested separately.
        // Check the actual identifying paint against its immediate surface,
        // not an optional decorative enclosing line.
        if(e.matches("input[type=file]")){
          boundaries.push({label,kind:"control",alternatives:[...(style.borderTopStyle!=="none"&&parseFloat(style.borderTopWidth)>0?[style.borderTopColor]:[]),style.backgroundColor],layers:outside});
        }else{
          const svg=e.querySelector("svg.sc-glyph");
          const text=e.textContent.trim();
          const iconOnly=!text&&!!svg&&!!ariaLabel;
          controls.at(-1).borderWidth=parseFloat(style.borderTopWidth);
          controls.at(-1).affordance=iconOnly?"glyph":text?"text":"missing";
          boundaries.push({label,kind:"button-affordance",alternatives:iconOnly?[getComputedStyle(svg).color]:text?[style.color]:[],layers:paintLayers(e),minimum:iconOnly?3:4.5});
        }
        if(focusVisible&&style.outlineStyle!=="none"&&parseFloat(style.outlineWidth)>0)boundaries.push({label,kind:"focus",alternatives:[style.outlineColor],layers:outside});
        if(e.matches("input[type=file]")){
          const native=getComputedStyle(e,"::file-selector-button");
          texts.push({label:label+"::file-selector-button",text:"Native file selection button",color:native.color,fontSize:parseFloat(native.fontSize),fontWeight:Number(native.fontWeight),layers:[{background:native.backgroundColor,complex:native.backgroundImage!=="none",group:!!groupEffect(native)},...paintLayers(e)],textShadow:native.textShadow});
        }
      }
      for(const pseudo of [null,"::before","::after"]){
        const s=getComputedStyle(e,pseudo);
        if(pseudo&&(s.content==="none"||s.content==="normal"))continue;
        if(!pseudo||s.animationName!=="none"||s.transitionDuration!=="0s"||s.boxShadow!=="none"||s.filter!=="none"||s.textShadow!=="none"||s.backgroundImage!=="none"){
          effects.push({label,pseudo,transitionProperty:s.transitionProperty,transitionDuration:s.transitionDuration,transitionDelay:s.transitionDelay,animationName:s.animationName,animationDuration:s.animationDuration,animationDelay:s.animationDelay,animationIterationCount:s.animationIterationCount,scrollBehavior:s.scrollBehavior,boxShadow:s.boxShadow,textShadow:s.textShadow,filter:s.filter,backgroundImage:s.backgroundImage,pointerEvents:s.pointerEvents});
        }
      }
    }
    const animations=document.getAnimations().map(a=>({state:a.playState,duration:a.effect?.getComputedTiming().endTime??null,animationName:a.animationName??null}));
    return {theme:theme.getAttribute("data-theme"),media:matchMedia("(prefers-reduced-motion: reduce)").matches,viewport:[innerWidth,innerHeight],documentWidth:document.documentElement.scrollWidth,texts,effects,controls,boundaries,art,animations};
  });
}
for(const [viewport,width,height] of viewports)for(const theme of ["light","dark"]){
  test("F08-ARCANE "+viewport+" "+theme+" contrast, glow, motion and interactive states",async({page,browser},info)=>{
    const evidence={candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",browser:info.project.name,browserVersion:browser.version(),viewport,theme,states:[],motionEvents:[],semanticTransitions:[],failures:[],review:[]};
    const errors=[];page.on("pageerror",error=>errors.push(String(error)));
    const soft=(condition,message)=>{if(!condition)evidence.failures.push(message);};
    async function settled(){
      await ready(page);
      await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
    }
    async function examine(state,reduced){
      await settled();
      const data=await sample(page);
      soft(data.theme===theme,state+": wrong theme");
      soft(data.media===reduced,state+": wrong motion preference");
      soft(data.documentWidth<=width+1,state+": horizontal overflow");
      for(const c of data.controls){soft(c.width>=44&&c.height>=44,state+": undersized "+c.label);if(c.affordance!==undefined){soft(c.borderWidth===0,state+": visible button border "+c.label);soft(c.affordance!=="missing",state+": missing identifying label/glyph "+c.label);}if(c.navLabelLines!==null){const iconOnly=c.ariaLabel==="Preferences";soft(c.navLabelLines===(iconOnly?0:1),state+": incorrect nav label geometry "+(c.ariaLabel??c.text)+" lines="+c.navLabelLines);if(iconOnly)soft(c.title==="Preferences",state+": missing Preferences tooltip fallback");}}
      soft(data.art.length>0,state+": original decorative artwork missing");
      for(const a of data.art)soft(a.hidden==="true"&&a.focusable==="false"&&a.pointerEvents==="none",state+": decorative artwork accessible/focusable/intercepts pointer "+a.label);
      for(const t of data.texts){
        const result=textContrast(t);
        if(result.status==="FAIL")evidence.failures.push({state,label:t.label,text:t.text,color:t.color,layers:t.layers,...result});
        if(result.status==="REVIEW")evidence.review.push({state,label:t.label,text:t.text,color:t.color,layers:t.layers,...result});
      }
      for(const boundary of data.boundaries){
        const results=boundary.alternatives.map(color=>textContrast({color,layers:boundary.layers,fontSize:boundary.minimum===4.5?16:24,fontWeight:700}));
        if(results.some(r=>r.status==="PASS"))continue;
        if(results.some(r=>r.status==="REVIEW"))evidence.review.push({state,...boundary,results,reason:"control/focus edge uses complex background"});
        else evidence.failures.push({state,...boundary,results,reason:"control identification or focus contrast below required threshold"});
      }
      for(const e of data.effects){
        const budget=motionBudget(e);
        if(reduced)soft(!budget.unknown&&!budget.infinite&&budget.transition<=.001&&budget.animation<=.001&&e.scrollBehavior!=="smooth",state+": reduced-motion violation "+e.label+(e.pseudo??"")+" "+JSON.stringify(budget));
        else{
          soft(!budget.infinite,state+": continuous animation "+e.label+(e.pseudo??""));
          if(budget.unknown||budget.transition>.5||budget.animation>.5)evidence.review.push({state,label:e.label,pseudo:e.pseudo,reason:"motion exceeds proposed 500ms review threshold or unknown timing",budget});
        }
      }
      if(reduced)soft(!data.animations.some(a=>a.state==="running"&&(a.duration===null||a.duration>1)),state+": active nontrivial animation under reduced motion");
      evidence.states.push({state,reduced,...data});
      // Normal-mode samples are captured with animations allowed; static reference
      // matrix remains separate and uses reduced motion for reproducibility.
      // Keep representative diagnostic images; the separate 63-image
      // deterministic reference matrix remains authoritative.
      if((!reduced&&["empty","keyboard-focus","confirm","error","settings","primary-hover"].includes(state))||(reduced&&["detail","confirm"].includes(state))){
        const filename=state+"-"+(reduced?"reduced":"normal")+".png",path=info.outputPath(filename);
        await page.screenshot({path,fullPage:true,scale:"css",animations:reduced?"disabled":"allow"});
        await info.attach(filename,{path,contentType:"image/png"});
      }
    }
    async function semanticTransition(label,action,verify){
      // Start before the real user click. Sample every rendered frame through
      // the entire declared 140ms transition, not just settled endpoints.
      await page.evaluate(()=>{
        window.__qaPolarity={frames:[],stop:false};
        function frame(time){
          const q=window.__qaPolarity;if(q.stop)return;
          const controls=[...document.querySelectorAll(".sc-theme button:not(:disabled)")].filter(e=>e.getClientRects().length).map(e=>{
            const s=getComputedStyle(e);
            const layers=[];
            for(let p=e;p;p=p.parentElement){const cs=getComputedStyle(p);layers.push({background:cs.backgroundColor,complex:cs.backgroundImage!=="none",group:Number(cs.opacity)<.999999||cs.filter!=="none"||cs.mixBlendMode!=="normal"});}
            return {text:e.getAttribute("aria-label")??e.textContent.trim(),color:s.color,fontSize:parseFloat(s.fontSize),fontWeight:Number(s.fontWeight),layers,current:e.getAttribute("aria-current"),pressed:e.getAttribute("aria-pressed")};
          });
          const transitions=document.getAnimations().map(a=>a.transitionProperty).filter(Boolean);
          q.frames.push({time,theme:document.querySelector(".sc-theme")?.getAttribute("data-theme"),controls,transitions});
          if(q.frames.length<180)requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
      try{
        await action();await verify();
        await page.evaluate(()=>new Promise(resolve=>{const start=performance.now();function observe(time){if(time-start>=220)resolve();else requestAnimationFrame(observe);}requestAnimationFrame(observe);}));
      }finally{
        const frames=await page.evaluate(()=>{window.__qaPolarity.stop=true;return window.__qaPolarity.frames;});
        const failures=[],unsafe=[];
        for(const frame of frames){
          for(const property of frame.transitions)if(["color","background-color","border-color","border-top-color","border-right-color","border-bottom-color","border-left-color","all"].includes(property))unsafe.push({time:frame.time,property});
          for(const t of frame.controls){const result=textContrast(t);if(result.status==="FAIL")failures.push({time:frame.time,text:t.text,color:t.color,layers:t.layers,...result});}
        }
        evidence.semanticTransitions.push({label,frames:frames.length,failures,unsafe,samples:frames});
        soft(frames.length>=5,label+": insufficient actual transition frames");
        soft(failures.length===0,label+": transient control contrast below threshold "+JSON.stringify(failures.slice(0,3)));
        soft(unsafe.length===0,label+": semantic polarity animates foreground/background "+JSON.stringify(unsafe.slice(0,3)));
      }
    }
    try{
      await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:"no-preference"});
      await page.goto("./?storage=browser-diagnostic#/library");await ready(page);await expect(input(page)).toBeEnabled();
      await page.evaluate(()=>{
        window.__qaArcaneEvents=[];
        for(const type of ["animationstart","animationend","animationcancel"])document.addEventListener(type,e=>window.__qaArcaneEvents.push({type,name:e.animationName,elapsed:e.elapsedTime,target:e.target.className,time:performance.now()}),true);
      });
      if(theme==="dark"){
        await nav(page,"Preferences").click();
        await semanticTransition("theme light→dark",()=>page.getByRole("button",{name:"Slate · Dark",exact:true}).click(),()=>expect(page.locator(".sc-theme")).toHaveAttribute("data-theme","dark"));
        await semanticTransition("Preferences→Library",()=>page.evaluate(()=>{location.hash="#/library";}),()=>expect(input(page)).toBeEnabled());
      }
      await expect(page.locator("footer")).toContainText("Offline assets ready");
      await examine("empty",false);
      await upload(page,JSON.stringify({...original,...longTitle}));await expect(detail(page).getByRole("heading",{name:longTitle.title,exact:true})).toBeVisible();
      const row=page.getByRole("region",{name:"Adventures"}).getByRole("button",{name:new RegExp(longTitle.title)});
      const deletion=detail(page).getByRole("button",{name:"Delete adventure",exact:true});
      await expect(row).toHaveAttribute("aria-current","true");await examine("detail",false);
      // Verify focus is visible and motion/decoration do not steal real clicks.
      await row.focus();await expect(row).toBeFocused();
      await page.keyboard.press("Tab");
      const focused=await page.evaluate(()=>{const e=document.activeElement,s=getComputedStyle(e);return {tag:e.tagName,outlineStyle:s.outlineStyle,outlineWidth:parseFloat(s.outlineWidth),shadow:s.boxShadow};});
      soft(focused.tag==="BUTTON"||focused.tag==="INPUT", "keyboard focus did not reach an interactive control");
      soft((focused.outlineStyle!=="none"&&focused.outlineWidth>=2)||focused.shadow!=="none","keyboard focus indicator missing");
      await examine("keyboard-focus",false);
      await deletion.hover();await examine("delete-hover",false);
      await deletion.click();
      const d=page.getByRole("dialog",{name:"Delete adventure?"});
      await expect(d.getByRole("button",{name:"Cancel"})).toBeFocused();
      await expect(d.getByText("ID: "+longTitle.id,{exact:true})).toBeInViewport();
      await expect(d.getByText("This cannot be undone without a backup.",{exact:true})).toBeInViewport();
      await examine("confirm",false);
      await page.keyboard.press("Escape");await expect(d).toHaveCount(0);await expect(deletion).toBeFocused();
      await page.evaluate(()=>{window.__qaArcaneEvents=[];});
      await upload(page,"{");await expect(page.getByRole("alert")).toBeVisible();
      await expect.poll(()=>page.evaluate(()=>window.__qaArcaneEvents.filter(e=>e.name==="sc-feedback"&&e.type==="animationend").length)).toBeGreaterThanOrEqual(1);
      const feedback=await page.evaluate(()=>window.__qaArcaneEvents);
      evidence.motionEvents.push({state:"error-feedback",events:feedback});
      soft(feedback.some(e=>e.name==="sc-feedback"&&e.type==="animationstart"),"normal feedback did not execute");
      for(const e of feedback.filter(e=>e.name==="sc-feedback"&&e.type==="animationend"))soft(e.elapsed<=.5,"feedback duration exceeded 500ms");
      await examine("error",false);
      await semanticTransition("Library→Preferences",()=>nav(page,"Preferences").click(),()=>expect(page.getByRole("heading",{name:"Preferences",exact:true})).toBeVisible());await examine("settings",false);
      const primary=page.getByRole("button",{name:theme==="dark"?"Slate · Dark":"Paper · Light",exact:true});
      await page.mouse.move(0,0);
      await expect.poll(()=>page.evaluate(()=>document.getAnimations().filter(a=>a.playState==="running").length)).toBe(0);
      await page.evaluate(()=>{window.__qaArcaneEvents=[];});
      const beforeHover=await primary.boundingBox();
      await primary.hover();await examine("primary-hover",false);
      const hoverCapable=await page.evaluate(()=>matchMedia("(hover: hover)").matches);
      if(hoverCapable){
        await expect.poll(()=>page.evaluate(()=>window.__qaArcaneEvents.filter(e=>e.name==="sc-sheen"&&e.type==="animationend").length)).toBe(1);
        const events=await page.evaluate(()=>window.__qaArcaneEvents.filter(e=>e.name==="sc-sheen"));
        evidence.motionEvents.push({state:"primary-hover",events});
        soft(events.filter(e=>e.type==="animationstart").length===1,"primary hover shimmer did not run exactly once");
        soft(events.filter(e=>e.type==="animationend").every(e=>e.elapsed<=.5),"primary shimmer exceeds 500ms");
      }else evidence.motionEvents.push({state:"primary-hover",outcome:"NOT_APPLICABLE_POINTER_MEDIA"});
      const afterHover=await primary.boundingBox();
      soft(!!beforeHover&&!!afterHover&&Math.abs(beforeHover.width-afterHover.width)<1&&Math.abs(beforeHover.height-afterHover.height)<1,"hover changed control dimensions");
      // Exercise both polarity directions in the live settings surface.
      const otherTheme=theme==="light"?"dark":"light";
      await semanticTransition("theme "+theme+"→"+otherTheme,()=>page.getByRole("button",{name:otherTheme==="dark"?"Slate · Dark":"Paper · Light",exact:true}).click(),()=>expect(page.locator(".sc-theme")).toHaveAttribute("data-theme",otherTheme));
      await semanticTransition("theme "+otherTheme+"→"+theme,()=>primary.click(),()=>expect(page.locator(".sc-theme")).toHaveAttribute("data-theme",theme));
      // Switch preference on the SAME running app, not only on a fresh context.
      await page.emulateMedia({reducedMotion:"reduce"});
      await expect.poll(()=>page.evaluate(()=>matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
      await examine("settings",true);
      await page.mouse.move(0,0);await page.evaluate(()=>{window.__qaArcaneEvents=[];});
      await primary.hover();await examine("primary-hover",true);
      soft(await page.evaluate(()=>window.__qaArcaneEvents.every(e=>e.name!=="sc-sheen")),"shimmer executed under reduced motion");
      await page.evaluate(()=>{location.hash="#/library";});await expect(input(page)).toBeEnabled();
      await row.click();await expect(detail(page).getByRole("heading",{name:longTitle.title,exact:true})).toBeVisible();
      await examine("detail",true);
      await deletion.click();await expect(d.getByRole("button",{name:"Cancel"})).toBeFocused();await examine("confirm",true);
      await page.keyboard.press("Escape");await expect(d).toHaveCount(0);await expect(deletion).toBeFocused();
      await upload(page,"{");await expect(page.getByRole("alert")).toBeVisible();await examine("error",true);
      await page.reload();await expect(detail(page).getByRole("heading",{name:longTitle.title,exact:true})).toBeVisible();
      await expect(page.locator(".sc-theme")).toHaveAttribute("data-theme",theme);
      soft(errors.length===0,"Unhandled runtime exceptions: "+errors.join("; "));
      expect(evidence.failures,"Measured appearance violations; unresolved gradient/backdrop cases are separately listed for review").toEqual([]);
    }finally{
      evidence.errors=errors;
      const path=info.outputPath("arcane-appearance-evidence.json");
      await writeFile(path,JSON.stringify(evidence,null,2));await info.attach("arcane-appearance-evidence.json",{path,contentType:"application/json"});
      console.log("QA_ARCANE "+JSON.stringify({candidate:evidence.candidate,browser:evidence.browser,viewport,theme,states:evidence.states.length,failures:evidence.failures,reviewCount:evidence.review.length}));
    }
  });
}
