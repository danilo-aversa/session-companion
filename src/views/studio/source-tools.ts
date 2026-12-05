import type { DraftEdit } from "../../domain/studio/contracts";
import type { Diagnostic } from "../../domain/adventure/contracts";
import { parseStrictJson } from "../../domain/adventure/json";

export function textBytes(text:string){return new TextEncoder().encode(text);}
export function readText(bytes:Uint8Array|undefined):string|null{
 if(!bytes)return null;
 try{return new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);}catch{return null;}
}
export function jsonSource<T>(bytes:Uint8Array|undefined):T|null{
 if(!bytes)return null;
 try{const parsed=parseStrictJson(bytes,"draft-source.json");return parsed&&typeof parsed==="object"&&!Array.isArray(parsed)?parsed as T:null;}catch{return null;}
}
export function jsonBytes(value:unknown){return textBytes(JSON.stringify(value,null,2)+"\n");}
export const isTextPath=(path:string)=>/\.(md|json)$/i.test(path);
export function overlayFiles(source:ReadonlyMap<string,Uint8Array>,edits:ReadonlyMap<string,DraftEdit>){
 const result=new Map(source);
 for(const edit of edits.values())if(edit.kind==="remove")result.delete(edit.path);else result.set(edit.path,edit.bytes);
 return result;
}
/** Collapse local presentation changes relative to the exact saved draft, not another store. */
export function stageEdits(source:ReadonlyMap<string,Uint8Array>,pending:ReadonlyMap<string,DraftEdit>,edits:readonly DraftEdit[]){
 const next=new Map(pending);
 for(const edit of edits){
  if(edit.kind==="remove"){if(source.has(edit.path))next.set(edit.path,edit);else next.delete(edit.path);}
  else next.set(edit.path,{kind:source.has(edit.path)?"replace":"add",path:edit.path,bytes:edit.bytes});
 }
 return next;
}
export function replaceText(path:string,text:string):DraftEdit{return {kind:"replace",path,bytes:textBytes(text)};}
export function replaceJson(path:string,value:unknown):DraftEdit{return {kind:"replace",path,bytes:jsonBytes(value)};}
export function currentToken(snapshot:{id:string;version:number;digest:string},candidate:{draftId:string;version:number;digest:string}|null,dirty:boolean){
 return !dirty&&candidate!==null&&candidate.draftId===snapshot.id&&candidate.version===snapshot.version&&candidate.digest===snapshot.digest;
}
export function diagnosticOf(error:unknown):Diagnostic|null{
 if(error&&typeof error==="object"&&"diagnostic" in error){const d=error.diagnostic;if(d&&typeof d==="object"&&"code" in d&&typeof d.code==="string"&&"path" in d&&typeof d.path==="string"&&"message" in d&&typeof d.message==="string"){
  return {code:d.code,path:d.path,message:d.message,...("line" in d&&typeof d.line==="number"?{line:d.line}:{})};
 }}
 return null;
}
export function moveItem<T>(items:readonly T[],index:number,direction:-1|1):T[]{
 const next=index+direction;const copy=[...items];if(index<0||index>=copy.length||next<0||next>=copy.length)return copy;
 const value=copy[index]!;copy[index]=copy[next]!;copy[next]=value;return copy;
}
