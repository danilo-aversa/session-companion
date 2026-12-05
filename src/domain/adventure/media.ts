import {type AssetMedia,reject} from "./contracts.ts";
import {crc32} from "./zip.ts";
const invalid=(p:string,m:string):never=>reject("ASSET_IMAGE",p,m);
function assert(v:unknown,p:string,m:string):asserts v{if(!v)invalid(p,m);}
function dimensions(w:number,h:number,p:string){assert(Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0&&w<=4096&&h<=4096&&w*h<=16000000,p,"Raster dimensions exceed bounds");}
const ascii=(b:Uint8Array,o:number,n:number)=>String.fromCharCode(...b.subarray(o,o+n));
async function verifyPng(bytes:Uint8Array,p:string){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=bytes.length;
 assert(n>=45&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v),p,"Invalid PNG signature");
 let offset=8,w=0,h=0,depth=0,color=0,interlace=0,seenHeader=false,seenPalette=false,seenEnd=false,seenData=false,dataClosed=false;
 const data:Uint8Array[]=[];let chunks=0;
 while(offset+12<=n){
  if(++chunks>4096)invalid(p,"PNG chunk limit exceeded");
  const size=d.getUint32(offset),type=ascii(bytes,offset+4,4),start=offset+8,end=start+size;
  assert(/^[A-Za-z]{4}$/.test(type)&&end+4<=n,p,"Invalid PNG chunk bounds");
  assert(crc32(bytes.subarray(offset+4,end))===d.getUint32(end),p,"PNG chunk CRC mismatch");
  if(!seenHeader&&type!=="IHDR")invalid(p,"Missing initial PNG header");
  if(type==="IHDR"){
   assert(!seenHeader&&size===13,p,"Duplicate or invalid PNG header");seenHeader=true;
   w=d.getUint32(start);h=d.getUint32(start+4);dimensions(w,h,p);depth=bytes[start+8]!;color=bytes[start+9]!;interlace=bytes[start+12]!;
   const depths:Record<number,number[]>={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
   assert(depths[color]?.includes(depth)&&bytes[start+10]===0&&bytes[start+11]===0&&(interlace===0||interlace===1),p,"Unsupported PNG color or compression");
  }else if(type==="PLTE"){assert(!seenPalette&&!seenData&&size>0&&size<=768&&size%3===0&&color!==0&&color!==4&&(color!==3||size/3<=2**depth),p,"Invalid PNG palette");seenPalette=true;}
  else if(type==="IDAT"){assert(!dataClosed&&(color!==3||seenPalette),p,"Invalid PNG image data order");seenData=true;data.push(bytes.subarray(start,end));}
  else if(type==="IEND"){assert(size===0&&seenData&&end+4===n,p,"Invalid PNG end record");seenEnd=true;break;}
  else{
   // Compressed metadata and animation add additional independent decompression
   // surfaces. Explicitly exclude them; plain ancillary text is bounded by the file.
   assert(!["acTL","fcTL","fdAT","iCCP","zTXt","iTXt"].includes(type),p,"Animated PNG or compressed ancillary content unsupported");
   assert(type[0]===type[0]?.toLowerCase(),p,"Unknown critical PNG chunk");
   if(seenData)dataClosed=true;
  }
  offset=end+4;
 }
 assert(seenEnd&&seenHeader,p,"Incomplete PNG");
 const channels=({0:1,2:3,3:1,4:2,6:4} as Record<number,number>)[color]!;
 const rows:number[]=[];
 const addRows=(width:number,height:number)=>{if(width>0&&height>0){const len=1+Math.ceil(width*channels*depth/8);for(let y=0;y<height;y++)rows.push(len);}};
 if(!interlace)addRows(w,h);
 else for(const [x,y,dx,dy] of [[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]] as const)addRows(Math.max(0,Math.ceil((w-x)/dx)),Math.max(0,Math.ceil((h-y)/dy)));
 const expected=rows.reduce((a,b)=>a+b,0);assert(expected>0&&expected<=64*1024*1024,p,"PNG decoded scanlines exceed 64 MiB");
 let part=0,pos=0,total=0,row=0,rowPos=0;
 try{
  const input=new ReadableStream<Uint8Array<ArrayBuffer>>({pull(controller){
   while(part<data.length&&pos>=data[part]!.length){part++;pos=0;}
   if(part>=data.length){controller.close();return;}
   const end=Math.min(data[part]!.length,pos+4096);controller.enqueue(Uint8Array.from(data[part]!.subarray(pos,end)));pos=end;
  }});
  const reader=input.pipeThrough(new DecompressionStream("deflate")).getReader();
  try{while(true){const {done,value}=await reader.read();if(done)break;
   if(total+value.length>expected){await reader.cancel();invalid(p,"PNG decoded data exceeds dimensions");}
   total+=value.length;
   let i=0;while(i<value.length){if(row>=rows.length)invalid(p,"PNG decoded row count exceeds dimensions");if(rowPos===0&&value[i]!>4)invalid(p,"Invalid PNG row filter");const take=Math.min(value.length-i,rows[row]!-rowPos);i+=take;rowPos+=take;if(rowPos===rows[row]){row++;rowPos=0;}}
  }}finally{reader.releaseLock();}
 }catch(e){if(e instanceof Error&&e.name==="PackageError")throw e;invalid(p,"Malformed PNG compressed image data");}
 assert(total===expected&&row===rows.length&&rowPos===0,p,"PNG decoded scanline size mismatch");
}
function verifyJpeg(bytes:Uint8Array,p:string){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=bytes.length;
 assert(n>=12&&d.getUint16(0)===0xffd8,p,"Invalid JPEG signature");let i=2,frame=false,scan=false,entropy=false,segments=0;
 while(i<n){
  if(entropy){while(i<n&&bytes[i]!==255)i++;if(i>=n)break;const start=i;while(i<n&&bytes[i]===255)i++;if(i>=n)break;const marker=bytes[i]!;
   if(marker===0||marker>=0xd0&&marker<=0xd7){i++;continue;}i=start;entropy=false;
  }
  assert(++segments<=65536&&bytes[i]===255,p,"Invalid JPEG marker");
  while(i<n&&bytes[i]===255)i++;assert(i<n,p,"Truncated JPEG marker");
  const marker=bytes[i++]!;
  if(marker===0xd9){assert(i===n&&frame&&scan,p,"JPEG missing frame/scan or has trailing data");return;}
  assert(marker!==0xd8&&marker!==0&&marker!==1&&!(marker>=0xd0&&marker<=0xd7)&&i+2<=n,p,"Unsupported JPEG marker");
  const len=d.getUint16(i);assert(len>=2&&i+len<=n,p,"Truncated JPEG segment");
  if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker)){
   assert(!frame&&[0xc0,0xc1,0xc2].includes(marker)&&len>=11&&bytes[i+2]===8,p,"Unsupported JPEG frame");
   const h=d.getUint16(i+3),w=d.getUint16(i+5),components=bytes[i+7]!;dimensions(w,h,p);
   assert([1,3,4].includes(components)&&len===8+3*components,p,"Invalid JPEG frame components");frame=true;
  }
  if(marker===0xda){assert(frame&&len>=8,p,"Invalid JPEG scan");scan=true;entropy=true;}
  i+=len;
 }
 invalid(p,"JPEG missing end marker");
}
function verifyWebp(bytes:Uint8Array,p:string){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=bytes.length;
 assert(n>=26&&ascii(bytes,0,4)==="RIFF"&&d.getUint32(4,true)+8===n&&ascii(bytes,8,4)==="WEBP",p,"Invalid WebP container");
 let i=12,frame=false,canvas:[number,number]|null=null,actual:[number,number]|null=null,count=0;
 while(i+8<=n){
  assert(++count<=4096,p,"WebP chunk limit");const type=ascii(bytes,i,4),size=d.getUint32(i+4,true),o=i+8,end=o+size,padded=end+(size&1);
  assert(padded<=n&&(!(size&1)||bytes[end]===0),p,"Invalid WebP chunk bounds");
  if(type==="VP8X"){assert(i===12&&!canvas&&size===10&&!(bytes[o]!&0xc3)&&bytes[o+1]===0&&bytes[o+2]===0&&bytes[o+3]===0,p,"Animated or invalid extended WebP");canvas=[1+bytes[o+4]!+(bytes[o+5]!<<8)+(bytes[o+6]!<<16),1+bytes[o+7]!+(bytes[o+8]!<<8)+(bytes[o+9]!<<16)];dimensions(canvas[0],canvas[1],p);}
  else if(type==="VP8L"){assert(!frame&&size>=5&&bytes[o]===0x2f,p,"Invalid lossless WebP");const bits=d.getUint32(o+1,true);assert((bits>>>29)===0,p,"Unsupported WebP version");actual=[(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];frame=true;}
  else if(type==="VP8 "){assert(!frame&&size>=10&&!(bytes[o]!&1)&&bytes[o+3]===0x9d&&bytes[o+4]===1&&bytes[o+5]===0x2a,p,"Invalid lossy WebP");actual=[d.getUint16(o+6,true)&0x3fff,d.getUint16(o+8,true)&0x3fff];frame=true;}
  else assert(["ALPH","ICCP","EXIF","XMP "].includes(type)&&canvas,p,"Unsupported WebP chunk");
  i=padded;
 }
 assert(i===n&&actual&&frame,p,"Incomplete WebP image");dimensions(actual[0],actual[1],p);
 if(canvas)assert(canvas[0]===actual[0]&&canvas[1]===actual[1],p,"WebP canvas/frame dimensions differ");
}
export async function verifyRaster(bytes:Uint8Array,media:AssetMedia,path:string):Promise<void>{
 if(media==="image/png")await verifyPng(bytes,path);
 else if(media==="image/jpeg")verifyJpeg(bytes,path);
 else if(media==="image/webp")verifyWebp(bytes,path);
 else invalid(path,"Unsupported raster type");
}
