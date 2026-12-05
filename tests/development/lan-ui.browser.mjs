import {test,expect} from "@playwright/test";
import {readFile} from "node:fs/promises";
test("Mounted browser host: selected OPFS diagnostic directory, QR invite, player approval, persisted HP, route lifetime and revoke",async({browser},info)=>{
 test.skip(info.project.name!=="chromium","Director requires File System Access; native physical picker remains manual");
 const dmContext=await browser.newContext(),guestContext=await browser.newContext();
 try{
 const dm=await dmContext.newPage(),guest=await guestContext.newPage(),base=info.project.use.baseURL;
 // Only OS picker/permission boundary is simulated; real OPFS handles, repository, live transport and UI.
 await dm.addInitScript(()=>{Object.defineProperty(window,"showDirectoryPicker",{configurable:true,value:()=>navigator.storage.getDirectory()});Object.defineProperty(FileSystemDirectoryHandle.prototype,"queryPermission",{configurable:true,value:async()=>"granted"});Object.defineProperty(FileSystemDirectoryHandle.prototype,"requestPermission",{configurable:true,value:async()=>"granted"})});
 await dm.goto(base+"#/live");
 await dm.getByRole("button",{name:"Choose data folder",exact:true}).click();
 await expect(dm.getByRole("button",{name:"Start browser host",exact:true})).toBeEnabled();
 const fixture=await readFile("fixtures/iteration-c/martial.json","utf8");
 const name=await dm.evaluate(async fixture=>{
 const load=p=>import(new URL(p,document.baseURI).href);
 const {reopenDirectory}=await load("src/data/directory-repository.ts"),{openNativeLibrary}=await load("src/data/native-library.ts"),{openCharacterStore}=await load("src/data/character-store.ts"),{interactionExample}=await load("src/domain/session-tools/example.ts"),{writeZip}=await load("src/domain/adventure/zip.ts");
 const repo=await reopenDirectory(),library=await openNativeLibrary(repo),characters=await openCharacterStore(repo);
 try{await library.importPackage(new File([writeZip(interactionExample())],"synthetic.scadventure"));await characters.importCharacter(new File([fixture],"synthetic.json"));const row=(await characters.list())[0];const scope={id:row.id,revision:row.revision,sessionId:"local"};const initial=await characters.openSession(scope);await characters.apply(scope,initial.version,{kind:"hp",current:27,max:initial.hp.max,temp:0});return row.name}finally{library.close();characters.close();repo.close()}
 },fixture);
 await dm.getByRole("button",{name:"Start browser host",exact:true}).click();
 await dm.locator(".sc-d-character-picker").getByRole("button").click();
 await dm.getByRole("button",{name:"Start session",exact:true}).click();
 await expect(dm).toHaveURL(/#\/live\/session\//);
 const sessionUrl=dm.url();
 await dm.getByRole("button",{name:"Create invitation",exact:true}).click();
 await expect(dm.getByRole("img",{name:"Pairing QR code"})).toBeVisible();
 const token=await dm.locator(".sc-d-invite-code").innerText();expect(token).toMatch(/^[a-f0-9]{64}$/);
 await guest.addInitScript(()=>{Object.defineProperty(window,"showDirectoryPicker",{configurable:true,value:()=>{throw Error("Guest must not open a directory")}})});
 await guest.goto(base+"#/live/join/player/"+token);
 await expect(guest.getByLabel("Pairing code")).toHaveValue(token);
 await guest.getByLabel("Device name").fill("Synthetic player");
 await guest.getByRole("button",{name:"Request pairing"}).click();
 const member=dm.locator(".sc-d-member").filter({hasText:"Synthetic player"});
 await member.getByRole("button",{name:"Approve",exact:true}).click();
 await dm.getByRole("button",{name:"Approve device",exact:true}).click();
 await expect(guest).toHaveURL(/#\/live\/session\//);
 await expect(guest.getByText("Approved · waiting for the Director to assign a character.")).toBeVisible();
 const assignment=member.getByLabel("Character for Synthetic player");
 await assignment.selectOption({label:name});
 await member.getByRole("button",{name:"Apply assignment"}).click();
 await expect(guest.getByRole("heading",{name,exact:true})).toBeVisible();
 await guest.getByRole("button",{name:"Decrease HP",exact:true}).click();
 await expect(guest.getByLabel("HP",{exact:true})).toHaveValue("31");
 await dm.evaluate(()=>{location.hash="#/adventures"});
 await expect(dm.locator(".sc-live-workspace")).toHaveCount(0);
 // Hash navigation only, not document reload; a module-owned host survives this.
 await dm.evaluate(url=>{location.hash=new URL(url).hash},sessionUrl);
 await expect(member.getByRole("button",{name:"Revoke",exact:true})).toBeVisible();
 await expect(guest.getByLabel("HP",{exact:true})).toHaveValue("31");
 await member.getByRole("button",{name:"Revoke",exact:true}).click();
 await dm.getByRole("button",{name:"Revoke access",exact:true}).click();
 await expect(guest.getByRole("heading",{name:"Access revoked"})).toBeVisible({timeout:15000});
 await dm.evaluate(async()=>{const {stopBrowserHost}=await import(new URL("src/data/browser-host.ts",document.baseURI).href);await stopBrowserHost()});
 }finally{await guestContext.close();await dmContext.close()}
});

test("Selected revision launch preserves explicit saved party and rejects a stale digest without creating a session",async({page},info)=>{
 test.skip(info.project.name!=="chromium","OPFS diagnostic directory");
 await page.addInitScript(()=>{Object.defineProperty(window,"showDirectoryPicker",{configurable:true,value:()=>navigator.storage.getDirectory()});Object.defineProperty(FileSystemDirectoryHandle.prototype,"queryPermission",{configurable:true,value:async()=>"granted"});Object.defineProperty(FileSystemDirectoryHandle.prototype,"requestPermission",{configurable:true,value:async()=>"granted"})});
 await page.goto(info.project.use.baseURL+"#/live");
 await page.getByRole("button",{name:"Choose data folder",exact:true}).click();
 await expect(page.getByRole("button",{name:"Start browser host",exact:true})).toBeEnabled();
 // Rendezvous is deliberately blocked: saved local session start must not require it.
 await page.route("http://127.0.0.1:4184/**",route=>route.abort());
 const fixture=await readFile("fixtures/iteration-c/martial.json","utf8");
 const result=await page.evaluate(async fixture=>{
 const load=p=>import(new URL(p,document.baseURI).href);
 const {reopenDirectory}=await load("src/data/directory-repository.ts"),{openNativeLibrary}=await load("src/data/native-library.ts"),{openCharacterStore}=await load("src/data/character-store.ts"),{interactionExample}=await load("src/domain/session-tools/example.ts"),{writeZip}=await load("src/domain/adventure/zip.ts"),{startBrowserSessionFromRevision,currentBrowserHost,stopBrowserHost}=await load("src/data/browser-host.ts");
 const repo=await reopenDirectory(),library=await openNativeLibrary(repo),archive=await openCharacterStore(repo);
 try{const imported=await library.importPackage(new File([writeZip(interactionExample())],"synthetic.scadventure"));await archive.importCharacter(new File([fixture],"synthetic.json"));const row=(await archive.list())[0],scope={id:row.id,revision:row.revision,sessionId:"local"},initial=await archive.openSession(scope);await archive.apply(scope,initial.version,{kind:"hp",current:27,max:initial.hp.max,temp:2});
 const session=await startBrowserSessionFromRevision({adventure:imported.revision,characters:[{...row,sessionId:"local"}]});
 const host=currentBrowserHost();const before=(await host.list()).length;
 const rejected=await startBrowserSessionFromRevision({adventure:imported.revision,characters:[{...row,digest:"0".repeat(64),sessionId:"local"}]}).then(()=>false,()=>true);
 const invitationFailed=await host.invite(session.id,"player").then(()=>false,()=>true);
 const stored=(await host.snapshot(session.id)).snapshot;return {hp:stored.characters[0].sheet.hp.current,temp:stored.characters[0].sheet.hp.temp,packageReady:stored.packageReady,rejected,unchanged:(await host.list()).length===before,invitationFailed};
 }finally{library.close();archive.close();repo.close();await stopBrowserHost()}
 },fixture);
 expect(result).toEqual({hp:27,temp:2,packageReady:true,rejected:true,unchanged:true,invitationFailed:true});
});
