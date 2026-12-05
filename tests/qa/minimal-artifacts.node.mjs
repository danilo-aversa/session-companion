import test from "node:test";
import assert from "node:assert/strict";
import {required,verifyMinimal} from "./minimal-artifacts.mjs";
const candidate="a".repeat(64);
const sizes={desktop:[1440,900],tablet:[820,1180],phone:[390,844]};
function fixtures(){
  return required.map(key=>{
    const [browser,viewport,theme]=key.split("/"),[width,height]=sizes[viewport];
    const states=["empty","settings","detail","delete-confirm","restore-confirm"].map(state=>({state,theme,width,height,documentWidth:width,documentHeight:height,mainText:"fixture",headings:[{}],controls:[{w:44,h:44}],ornaments:[{className:"sc-drafting-field",opacity:.12,hidden:"true",focusable:"false",pointer:"none",external:false}],navButtons:[{y:0},{y:0}]}));
    const icons=["Preferences","Delete adventure","Export backup"].map(name=>({name,before:{name,title:name,tag:"BUTTON",visibleText:[],width:44,height:44,svg:{hidden:"true",focusable:"false",pointer:"none",color:"rgb(0,0,0)"},layers:[{background:"rgb(255,255,255)",complex:false,group:false}]},focused:{focusVisible:true,outline:"solid",outlineWidth:3},tip:{text:name,display:"block",visibility:"visible",opacity:1,position:"absolute",rect:{left:0,right:100},clipped:[],color:"rgb(255,255,255)",background:"rgb(0,0,0)",fontSize:12,fontWeight:600}}));
    return {candidate,browser,viewport,theme,states,icons,failures:[],errors:[],review:[]};
  });
}
test("Minimal evidence requires actual complete 18-scenario matrix",()=>{
  const rows=fixtures();assert.equal(verifyMinimal(rows,candidate).automatedPass,true);
  assert.equal(verifyMinimal(rows.slice(1),candidate).automatedPass,false);
  assert.throws(()=>verifyMinimal([...rows,rows[0]],candidate),/duplicate/);
  assert.throws(()=>verifyMinimal(rows,"b".repeat(64)),/mismatch/);
});
test("Minimal evidence fails on clipped tooltip, missing icon, intrusive art and narrow target",()=>{
  const rows=fixtures();rows[0].icons[0].tip.clipped.push("header");
  rows[1].icons.pop();rows[2].states[0].ornaments[0].pointer="auto";rows[3].states[1].controls[0].h=40;
  rows[4].icons[2].tip.color="rgb(0,0,0)";rows[5].states[2].navButtons[1].y=44;
  assert.equal(verifyMinimal(rows,candidate).issues.length,6);
});
