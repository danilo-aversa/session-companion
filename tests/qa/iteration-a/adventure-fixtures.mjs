import {deflateSync} from "node:zlib";
import {crc32,zip,hostileArchives} from "./zip-fixtures.mjs";
const json=x=>JSON.stringify(x,null,2);
export const key={id:"qa-clockwork-archive",revision:"r1"};
export const start={chapterId:"arrival",sectionId:"court"};
export const next={chapterId:"vault",sectionId:"gate"};
export const privateMarkers=["QA_PRIVATE_SECTION_741","QA_PRIVATE_NOTE_742","QA_PRIVATE_SECRET_743","QA_PRIVATE_ENTITY_744","QA_PRIVATE_LABEL_745","QA_PRIVATE_ASSET_LABEL_746","QA_PRIVATE_SECTION_LABEL_747","QA_PRIVATE_BACKLINK_748","QA_PRIVATE_SUMMARY_749"];
export const publicMarker="QA_PUBLIC_LANTERN_741";
function pngChunk(type,data){
 const t=Buffer.from(type),len=Buffer.alloc(4),crc=Buffer.alloc(4);
 len.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([t,data])));
 return Buffer.concat([len,t,data,crc]);
}
export function localPng(width=2,height=2,padding=0){
 const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
 const rows=Buffer.alloc(height*(1+3*width));for(let y=0;y<height;y++)for(let x=0;x<width;x++){const at=y*(1+3*width)+1+x*3;rows[at]=x%256;rows[at+1]=y%256;rows[at+2]=(x+y)%256;}
 const parts=[Buffer.from([137,80,78,71,13,10,26,10]),pngChunk("IHDR",header),pngChunk("IDAT",deflateSync(rows))];
 if(padding)parts.push(pngChunk("tEXt",Buffer.concat([Buffer.from("QA\0"),Buffer.alloc(padding,65)])));
 parts.push(pngChunk("IEND",Buffer.alloc(0)));return Buffer.concat(parts);
}
const entities=[
 {id:"warden",type:"npc",title:"Archive Warden",description:"A copper lantern illuminates the inventory.",visibility:"public",relationships:[{type:"clue",id:"seal"},{type:"npc",id:"hidden-warden"}]},
 {id:"hidden-warden",type:"npc",title:"QA_PRIVATE_BACKLINK_748",description:"QA_PRIVATE_ENTITY_744",visibility:"private",relationships:[{type:"npc",id:"warden"}]},
 {id:"seal",type:"clue",title:"Copper seal",description:"The copper lantern seal opens the archive.",visibility:"public",relationships:[]},
 {id:"hall",type:"location",title:"Archive hall",description:"A hall under a copper lantern.",visibility:"public",relationships:[]},
 {id:"watch",type:"encounter",title:"Clockwork watch",description:"A quiet patrol.",visibility:"private",relationships:[{type:"location",id:"hall"}]},
 {id:"letter",type:"handout",title:"Invitation",description:"Present the copper seal.",visibility:"public",relationships:[]},
 {id:"goal",type:"objective",title:"Recover the inventory",description:"Find the missing ledger.",visibility:"private",relationships:[]},
 {id:"clock",type:"lore",title:"Clockwork lore",description:"The archive opens at dusk.",visibility:"public",relationships:[]}
];
const arrival=[
"# The courtyard {#court public}","",
"QA_PUBLIC_LANTERN_741. A **copper lantern** stands beside the *archive*.","",
":::read-aloud public","The brass door opens with a chime.",":::","",
"Meet [Archive Warden](entity:npc/warden) and inspect [Copper seal](entity:clue/seal). Continue to [Gate](section:vault/gate).","",
"![Public seal](asset:seal-image)","",
"Do not reveal [QA_PRIVATE_LABEL_745](entity:npc/hidden-warden), [QA_PRIVATE_SECTION_LABEL_747](section:arrival/hidden), or ![QA_PRIVATE_ASSET_LABEL_746](asset:private-image).","",
"- Inspect the seal.","- Ask the warden.","",
"1. Open the ledger.","2. Check the date.","",
"| Item | Count |","| --- | --- |","| Lantern | 2 |","",
"~~~text","literal <script> and entity:npc/warden","~~~","",
":::dm-note","QA_PRIVATE_NOTE_742. Ask about the [Copper seal](entity:clue/seal).",":::","",
"## Hidden ledger {#hidden}","",
"QA_PRIVATE_SECTION_741. The [Archive Warden](entity:npc/warden) knows the truth.","",
":::handout public","This block is public inside a private section; QA_PRIVATE_SECRET_743 must stay private.",":::","",
":::secret","QA_PRIVATE_SECRET_743",":::"
].join("\n").replaceAll("~~~","\x60\x60\x60");
const vault=[
"# Gate {#gate public}","","Use the [Copper seal](entity:clue/seal).","",
":::check","Inspect the hinge.",":::","",
":::encounter","Consult [Clockwork watch](entity:encounter/watch).",":::","",
":::handout public","Read [Invitation](entity:handout/letter).",":::","",
"Return to [Courtyard](section:arrival/court).","","## Ledger {#ledger}","","Recover [the inventory](entity:objective/goal)."
].join("\n");
export function entries({revision="r1",title="The Clockwork Archive",method=8,assetPadding=0}={}){
 const manifest={format:"session-companion-adventure",schemaVersion:1,...key,revision,title,summary:"QA_PRIVATE_SUMMARY_749. An original synthetic short session.",chapters:[{id:"arrival",title:"Arrival",path:"chapters/arrival.md"},{id:"vault",title:"Vault",path:"chapters/vault.md"}],entities:entities.map(e=>({id:e.id,type:e.type,path:"entities/"+e.id+".json"})),assets:[{id:"seal-image",path:"assets/seal.png",mediaType:"image/png",visibility:"public"},{id:"private-image",path:"assets/private.png",mediaType:"image/png",visibility:"private"}]};
 return [{name:"manifest.json",data:json(manifest),method},{name:"chapters/arrival.md",data:arrival,method},{name:"chapters/vault.md",data:vault,method},...entities.map(e=>({name:"entities/"+e.id+".json",data:json(e),method})),{name:"assets/seal.png",data:localPng(2,2,assetPadding),method:0},{name:"assets/private.png",data:localPng(),method:0}];
}
export function packageBytes(options){return zip(entries(options)).bytes;}
export function packageFile(bytes){return {size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};}
export function alter(base,path,change){
 const a=base.map(e=>({...e})),e=a.find(e=>e.name===path);if(!e)throw Error("Fixture path absent "+path);e.data=change(e.data);return a;
}
export function packageCases(){
 const base=entries(),cases=hostileArchives(base);
 const put=(id,a)=>cases.push({id,bytes:zip(a).bytes});
 const manifest=(id,change)=>put(id,alter(base,"manifest.json",s=>{const x=JSON.parse(s);change(x);return json(x);}));
 const markdown=(id,append)=>put(id,alter(base,"chapters/arrival.md",s=>s+"\n\n"+append));
 manifest("unknown-version",m=>m.schemaVersion=2);
 manifest("oversized-summary",m=>m.summary="a".repeat(4097));
 put("duplicate-json-key",alter(base,"manifest.json",s=>s.replace('"schemaVersion": 1,','"schemaVersion": 1, "schemaVersion": 1,')));
 manifest("unknown-manifest-property",m=>m.javascript="alert(1)");
 manifest("invalid-id",m=>m.id="qa/id");
 manifest("duplicate-chapter-id",m=>m.chapters[1].id=m.chapters[0].id);
 manifest("duplicate-descriptor-path",m=>m.chapters[1].path=m.chapters[0].path);
 manifest("unknown-entity-type",m=>m.entities[0].type="spell");
 manifest("missing-declared-asset",m=>m.assets[0].path="assets/missing.png");
 manifest("unsupported-active-asset",m=>m.assets[0].mediaType="image/svg+xml");
 put("duplicate-case-path",[...base,{name:"MANIFEST.json",data:"{}"}]);
 put("undeclared-file",[...base,{name:"assets/undeclared.png",data:localPng()}]);
 put("missing-chapter",base.filter(e=>e.name!=="chapters/vault.md"));
 put("entity-id-mismatch",alter(base,"entities/warden.json",s=>json({...JSON.parse(s),id:"different"})));
 put("broken-relationship",alter(base,"entities/warden.json",s=>json({...JSON.parse(s),relationships:[{type:"npc",id:"missing"}]})));
 put("malformed-entity",alter(base,"entities/warden.json",()=>"{"));
 put("asset-signature-mismatch",alter(base,"assets/seal.png",()=>Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")));
 put("corrupt-png-no-idat",alter(base,"assets/seal.png",()=>{
  const header=Buffer.alloc(13);header.writeUInt32BE(2,0);header.writeUInt32BE(2,4);header[8]=8;header[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk("IHDR",header),pngChunk("IEND",Buffer.alloc(0))]);
 }));
 put("invalid-utf8-chapter",alter(base,"chapters/arrival.md",()=>Buffer.from([0x23,0x20,0xc3,0x28])));
 markdown("broken-entity-reference","[missing](entity:npc/absent)");
 markdown("broken-section-reference","[missing](section:vault/absent)");
 markdown("broken-asset-reference","![missing](asset:absent)");
 markdown("duplicate-section-id","# Another courtyard {#court}");
 markdown("missing-section-id","# Missing stable ID");
 markdown("unknown-semantic",":::execute\nrun\n:::");
 markdown("unclosed-semantic",":::read-aloud\nNever closed");
 markdown("unsafe-javascript-link","[click](javascript:alert%281%29)");
 markdown("unsafe-data-link","[click](data:text/html;base64,PHNjcmlwdD4=)");
 markdown("raw-html","<img src=\"https://qa.invalid/trace.png\" onerror=\"alert(1)\">");
 markdown("remote-image","![remote](https://qa.invalid/trace.png)");
 markdown("private-secret-public",":::secret public\nNever public\n:::");
 return cases;
}
// Exact 5 MiB archive, synthetic valid PNG ancillary text padded; never private input.
export function performancePackage(){
 const target=5*1024*1024;
 const base=packageBytes({revision:"perf",assetPadding:1});
 const bytes=packageBytes({revision:"perf",assetPadding:target-base.length+1});
 if(bytes.length!==target)throw Error("Performance fixture not exactly 5 MiB");
 return bytes;
}
