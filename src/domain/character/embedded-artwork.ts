/** Raster artwork carried in a Foundry export. No URL, file path, SVG, remote
 * fetch or executable asset ever crosses this boundary. */
export const ARTWORK_CHARS=262144;
export const ARTWORK_PAGE=16384;
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const prefix=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
export function embeddedArtwork(value:unknown):string|null{
 if(typeof value!=="string"||value.length>ARTWORK_CHARS)return null;
 const m=prefix.exec(value);if(!m||m[2]!.length%4!==0)return null;
 try{
  const bytes=atob(m[2]!);if(bytes.length<16||btoa(bytes)!==m[2])return null;
  const u=(i:number)=>bytes.charCodeAt(i);
  if(m[1]==="png"){
   if(bytes.slice(0,8)!=="\x89PNG\r\n\x1a\n"||bytes.slice(12,16)!=="IHDR"||bytes.length<33)return null;
   const width=u(16)*16777216+u(17)*65536+u(18)*256+u(19),height=u(20)*16777216+u(21)*65536+u(22)*256+u(23);
   if(width<1||height<1||width>2048||height>2048)return null;
  }else if(m[1]==="jpeg"){
   if(u(0)!==255||u(1)!==216||u(2)!==255||u(bytes.length-2)!==255||u(bytes.length-1)!==217)return null;
   // Read a bounded SOF marker; reject malformed segments and excessive dimensions.
   let i=2,found=false;
   while(i+9<bytes.length&&u(i)===255){while(u(i)===255)i++;const marker=u(i++);if(marker===218||marker===217)break;if(i+2>bytes.length)break;const len=u(i)*256+u(i+1);if(len<2||i+len>bytes.length)break;
    if([192,193,194].includes(marker)&&len>=8){const h=u(i+3)*256+u(i+4),w=u(i+5)*256+u(i+6);found=w>0&&h>0&&w<=2048&&h<=2048;break;}i+=len;
   }
   if(!found)return null;
  }else{
   if(bytes.slice(0,4)!=="RIFF"||bytes.slice(8,12)!=="WEBP"||bytes.length<30)return null;
   const size=u(4)+u(5)*256+u(6)*65536+u(7)*16777216;if(size+8!==bytes.length)return null;
   const tag=bytes.slice(12,16);let w=0,h=0;
   if(tag==="VP8X"){if(u(20)&2)return null;w=1+u(24)+u(25)*256+u(26)*65536;h=1+u(27)+u(28)*256+u(29)*65536;}
   else if(tag==="VP8 "&&bytes.slice(23,26)==="\x9d\x01\x2a"){w=(u(26)+u(27)*256)&16383;h=(u(28)+u(29)*256)&16383;}
   else if(tag==="VP8L"&&u(20)===47){w=1+((u(21)|u(22)<<8)&16383);h=1+((u(22)>>6|u(23)<<2|u(24)<<10)&16383);}
   if(w<1||h<1||w>2048||h>2048)return null;
  }
  return value;
 }catch{return null;}
}
export function findArtwork(raw:unknown,scope:"actor"|"entry",id:string):string{
 const root=obj(raw);
 if(scope==="actor")return embeddedArtwork(root.img)??"";
 const items=Array.isArray(root.items)?root.items:[];
 const item=items.find(i=>obj(i)._id===id);
 return embeddedArtwork(obj(item).img)??"";
}
