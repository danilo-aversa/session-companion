// Independent raw ZIP fixture writer. Never used by production. Synthetic data only.
// ZIP32 local + central records, stored/deflated methods, explicit byte mutations.
import {deflateRawSync} from "node:zlib";
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
export function zip(entries,{comment="",disk=0,centralCount,centralOffset,centralSize,tail=Buffer.alloc(0)}={}){
  const locals=[],centers=[],offsets=[];let offset=0,centralLength=0;
  for(const entry of entries){
    const name=Buffer.from(entry.name),centralName=Buffer.from(entry.centralName??name);
    const data=Buffer.from(entry.data??""),method=entry.method??0;
    const payload=entry.payload??(method===8?deflateRawSync(data):data);
    const crc=entry.crc??crc32(data),flags=entry.flags??0x800;
    const localExtra=Buffer.from(entry.localExtra??[]),centralExtra=Buffer.from(entry.centralExtra??[]);
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(entry.localFlags??flags,6);local.writeUInt16LE(entry.localMethod??method,8);
    local.writeUInt32LE(entry.localCrc??crc,14);local.writeUInt32LE(entry.localCompressed??payload.length,18);local.writeUInt32LE(entry.localSize??data.length,22);local.writeUInt16LE(name.length,26);local.writeUInt16LE(localExtra.length,28);
    const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(0x314,4);central.writeUInt16LE(20,6);central.writeUInt16LE(flags,8);central.writeUInt16LE(method,10);central.writeUInt32LE(crc,16);central.writeUInt32LE(entry.compressed??payload.length,20);central.writeUInt32LE(entry.size??data.length,24);central.writeUInt16LE(centralName.length,28);central.writeUInt16LE(centralExtra.length,30);central.writeUInt16LE(entry.disk??0,34);central.writeUInt32LE(entry.attributes??0x81a40000,38);central.writeUInt32LE(entry.localOffset??offset,42);
    offsets.push({local:offset,body:offset+30+name.length+localExtra.length,centralRelative:centralLength});
    locals.push(local,name,localExtra,payload);centers.push(central,centralName,centralExtra);
    offset+=local.length+name.length+localExtra.length+payload.length;centralLength+=central.length+centralName.length+centralExtra.length;
  }
  const end=Buffer.alloc(22),c=Buffer.from(comment);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(disk,4);end.writeUInt16LE(disk,6);end.writeUInt16LE(centralCount??entries.length,8);end.writeUInt16LE(centralCount??entries.length,10);end.writeUInt32LE(centralSize??centralLength,12);end.writeUInt32LE(centralOffset??offset,16);end.writeUInt16LE(c.length,20);
  return {bytes:Buffer.concat([...locals,...centers,end,c,tail]),offsets:offsets.map(x=>({...x,central:offset+x.centralRelative})),centralOffset:offset,endOffset:offset+centralLength};
}
const copyEntries=entries=>entries.map(e=>({...e}));
const add=(entries,name,data="QA synthetic")=>[...copyEntries(entries),{name,data}];
export function hostileArchives(validEntries,limits={entries:512,entryBytes:1048576,totalBytes:67108864}){
  if(!validEntries.some(e=>e.name==="manifest.json"))throw Error("Root manifest fixture required");
  const cases=[];
  const put=(id,entries,options)=>cases.push({id,bytes:zip(entries,options).bytes});
  const mutate=(id,fn)=>{const a=copyEntries(validEntries);fn(a);put(id,a);};
  for(const [id,path] of [["traversal","../escape.txt"],["nested-traversal","chapters/../../escape.txt"],["absolute","/escape.txt"],["drive","C:/escape.txt"],["backslash","chapters\\escape.txt"],["dot-segment","chapters/./escape.txt"],["empty-segment","chapters//escape.txt"],["nul-path","assets/a\0b.txt"]])put(id,add(validEntries,path));
  put("duplicate-manifest",add(validEntries,"manifest.json","{}"));
  put("symlink", [...copyEntries(validEntries),{name:"assets/link.txt",data:"../private",attributes:0xa1ff0000}]);
  mutate("bom-path",a=>a[0].name=Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from(a[0].name)]));
  mutate("invalid-utf8-path",a=>a[0].name=Buffer.from([0xc3,0x28,0x2e,0x6a,0x73,0x6f,0x6e]));
  mutate("encrypted",a=>a[0].flags=0x801);
  mutate("unsupported-extra",a=>a[0].centralExtra=Buffer.from([0x99,0x99,0,0]));
  mutate("truncated-extra",a=>a[0].localExtra=Buffer.from([0x55,0x54,0x04,0]));
  mutate("missing-data-descriptor",a=>a[0].flags=0x808);
  mutate("overlap-offset",a=>a[1].localOffset=0);
  mutate("unsupported-method",a=>a[0].method=99);
  mutate("bad-crc",a=>a[0].crc=(crc32(Buffer.from(a[0].data??""))^1)>>>0);
  mutate("local-central-crc",a=>a[0].localCrc=(crc32(Buffer.from(a[0].data??""))^1)>>>0);
  mutate("local-central-name",a=>a[0].centralName="different.json");
  mutate("local-central-method",a=>a[0].localMethod=99);
  mutate("local-central-flags",a=>a[0].localFlags=0x801);
  mutate("out-of-range-offset",a=>a[0].localOffset=0xfffffff0);
  mutate("advertised-entry-limit",a=>{a[0].size=limits.entryBytes+1;a[0].localSize=limits.entryBytes+1;});
  mutate("zip64-sentinel",a=>{a[0].size=0xffffffff;a[0].localSize=0xffffffff;});
  mutate("invalid-deflate",a=>{a[0].method=8;a[0].payload=Buffer.from([0xff,0xff,0xff]);});
  mutate("underreported-output",a=>{a[0].data=Buffer.alloc(limits.entryBytes+1,65);a[0].method=8;a[0].size=1;a[0].localSize=1;});
  mutate("invalid-utf8-manifest",a=>{const e=a.find(x=>x.name==="manifest.json");e.data=Buffer.from([0x7b,0xc3,0x28,0x7d]);});
  put("total-uncompressed-limit",[...copyEntries(validEntries),...Array.from({length:9},(_,i)=>({name:"assets/large"+i+".png",data:"",method:8,size:8*1048576,localSize:8*1048576}))]);
  put("entry-count", [...copyEntries(validEntries),...Array.from({length:limits.entries+1},(_,i)=>({name:"extra/"+i+".txt",data:""}))]);
  put("split-disk",validEntries,{disk:1});
  put("central-count-mismatch",validEntries,{centralCount:validEntries.length+1});
  put("central-offset-outside",validEntries,{centralOffset:0xfffffff0});
  put("central-size-outside",validEntries,{centralSize:0xfffffff0});
  const raw=zip(validEntries).bytes;
  cases.push({id:"truncated-end",bytes:raw.subarray(0,raw.length-8)},{id:"truncated-local",bytes:raw.subarray(0,20)},{id:"not-zip",bytes:Buffer.from("not an archive")});
  return cases;
}
