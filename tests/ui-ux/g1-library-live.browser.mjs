import {test,expect} from "@playwright/test";
import {packageBytes,title} from "../qa/iteration-f/playable-fixture.mjs";
import {nativeCharacter} from "../qa/iteration-c/character-fixtures.mjs";
const btn=(p,name)=>p.getByRole("button",{name,exact:true});
test("G1 Library selected revision starts real browser-host and selected party, QR pairing, HP and route lifetime",async({browser},info)=>{
 const dc=await browser.newContext(),gc=await browser.newContext();
 try{
  const dm=await dc.newPage(),guest=await gc.newPage();
  // Only OS-picker/permission boundary replaced. Actual OPFS repository and
  // production UI, signaling, WebRTC, authority and receipts; not physical picker proof.
  await dm.addInitScript(()=>{Object.defineProperty(window,"showDirectoryPicker",{configurable:true,value:()=>navigator.storage.getDirectory()});Object.defineProperty(FileSystemDirectoryHandle.prototype,"queryPermission",{configurable:true,value:async()=>"granted"});Object.defineProperty(FileSystemDirectoryHandle.prototype,"requestPermission",{configurable:true,value:async()=>"granted"});});
  await dm.goto("./#/settings");await btn(dm,"Storage").click();
  await btn(dm,"Choose data folder").click();await expect(dm.getByText("Read/write permission granted",{exact:true})).toBeVisible();
  await btn(dm.getByRole("navigation",{name:"Main navigation"}),"Library").click();
  const field=dm.getByLabel("Adventure package (.scadventure)",{exact:true});await expect(field).toBeEnabled();await field.setInputFiles({name:"synthetic.scadventure",mimeType:"application/zip",buffer:packageBytes()});
  await expect(dm.getByRole("heading",{name:title,exact:true})).toBeVisible();
  await btn(dm.getByRole("navigation",{name:"Main navigation"}),"Characters").click();
  await btn(dm,"Import character").click();
  const actor=nativeCharacter("caster"),other={...nativeCharacter("martial"),id:"g1-other-character",name:"QA unselected"};
  const input=dm.getByLabel("Character JSON",{exact:true});
  await expect(input).toBeEnabled();await input.setInputFiles({name:"selected.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(actor))});await expect(dm.getByText(actor.name,{exact:true}).first()).toBeVisible();
  await btn(dm,"Import character").click();await expect(input).toBeEnabled();await input.setInputFiles({name:"unselected.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(other))});await expect(dm.getByText(other.name,{exact:true}).first()).toBeVisible();
  await dm.locator(".sc-c-library-list").getByRole("button",{name:new RegExp(actor.name)}).click();await btn(dm,"Open character sheet").click();await dm.getByLabel("Session ID",{exact:true}).fill("local");await btn(dm,"Open session copy").click();await expect(dm.getByLabel("HP",{exact:true})).toHaveValue("23");await btn(dm,"Decrease HP").click();await expect(dm.getByLabel("HP",{exact:true})).toHaveValue("22");
  await btn(dm.getByRole("navigation",{name:"Main navigation"}),"Library").click();
  await expect(dm.getByText("Local start available · pairing checked on invitation",{exact:true})).toBeVisible();
  await btn(dm,"Choose characters · 0").click();const choices=dm.getByRole("region",{name:"Live character selection"});
  await choices.getByLabel("Character source").selectOption("local");await btn(choices,actor.name+" · r1 · HP 22").click();await expect(btn(choices,actor.name+" · r1 · HP 22")).toHaveAttribute("aria-pressed","true");await expect(btn(choices,other.name+" · r1")).toHaveCount(0);
  await btn(dm,"Start live session").click();await expect(dm).toHaveURL(/#\/live\/session\//,{timeout:30000});
  const sessionUrl=dm.url();await expect(dm.getByRole("heading",{name:title,exact:true})).toBeVisible();
  await expect(dm.getByLabel("Service URL",{exact:true})).toHaveCount(0);await expect(dm.getByLabel("Publishable key",{exact:true})).toHaveCount(0);
  await btn(dm,"Create invitation").click();await expect(dm.getByRole("img",{name:"Pairing QR code"})).toBeVisible();
  const token=await dm.locator(".sc-d-invite-code").innerText();expect(token).toMatch(/^[a-f0-9]{64}$/);
  await guest.addInitScript(()=>{Object.defineProperty(window,"showDirectoryPicker",{configurable:true,value:()=>{throw Error("Guest must not request directory")}})});
  await guest.goto(info.project.use.baseURL+"#/live/join/player/"+token);
  await expect(guest.getByLabel("Pairing code")).toHaveValue(token);await guest.getByLabel("Device name").fill("Synthetic player");await btn(guest,"Request pairing").click();
  const member=dm.locator(".sc-d-member").filter({hasText:"Synthetic player"});await btn(member,"Approve").click();await btn(dm,"Approve device").click();
  await expect(guest).toHaveURL(/#\/live\/session\//);await expect(guest.getByText("Approved · waiting for the Director to assign a character.")).toBeVisible();
  const assignment=member.getByLabel("Character for Synthetic player");await expect(assignment.locator("option")).toHaveCount(2);await assignment.selectOption({label:actor.name});await btn(member,"Apply assignment").click();
  await expect(guest.getByRole("heading",{name:actor.name,exact:true})).toBeVisible();await expect(guest.getByLabel("HP",{exact:true})).toHaveValue("22");await btn(guest,"Decrease HP").click();await expect(guest.getByLabel("HP",{exact:true})).toHaveValue("21");
  await expect(guest.getByRole("navigation",{name:"Main navigation"})).toHaveCount(0);
  await btn(dm.getByRole("navigation",{name:"Main navigation"}),"Library").click();await expect(dm.getByRole("heading",{name:title,exact:true})).toBeVisible();
  await dm.evaluate(url=>{location.hash=new URL(url).hash},sessionUrl);await expect(btn(member,"Revoke")).toBeVisible();await expect(guest.getByLabel("HP",{exact:true})).toHaveValue("21");
  await btn(member,"Revoke").click();await btn(dm,"Revoke access").click();await expect(guest.getByRole("heading",{name:"Access revoked"})).toBeVisible({timeout:15000});
 }finally{await gc.close();await dc.close();}
});
