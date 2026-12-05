import {reject} from "./contracts.ts";
import {decodeText} from "./zip.ts";
/** JSON.parse plus an explicit lexical pass rejects duplicate keys, including
 * escaped aliases, and bounds nesting. No eval or executable reviver. */
export function parseStrictJson(bytes:Uint8Array,path:string):unknown{
 const s=decodeText(bytes,path);let value:unknown;try{value=JSON.parse(s) as unknown;}catch{return reject("JSON",path,"Invalid JSON");}
 const frames:(Set<string>|null)[]=[];
 for(let i=0;i<s.length;i++){
  const c=s[i];
  if(c==="{"||c==="["){frames.push(c==="{"?new Set<string>():null);if(frames.length>32)reject("JSON_LIMIT",path,"JSON nesting limit exceeded");}
  else if(c==="}"||c==="]")frames.pop();
  else if(c==='"'){
   const start=i++;while(i<s.length&&s[i]!=='"'){if(s[i]==="\\")i++;i++;}
   let j=i+1;while(/\s/.test(s[j]??""))j++;
   if(s[j]===":"){const key=JSON.parse(s.slice(start,i+1)) as string,frame=frames.at(-1);if(frame?.has(key))reject("JSON_DUPLICATE",path,"Duplicate JSON property: "+key);frame?.add(key);}
  }
 }
 return value;
}
