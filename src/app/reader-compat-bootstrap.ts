/** Small, feature-detected standard API gaps on iOS 12.5.
 * Do not emulate BigInt, WebCrypto, secure random, or archive validation. */
export async function startCompatReader(root:HTMLElement){
 if(!window.isSecureContext||typeof crypto==="undefined"||!crypto.subtle||typeof crypto.getRandomValues!=="function"||
  typeof TextEncoder==="undefined"||typeof TextDecoder==="undefined"||typeof AbortController==="undefined"||
  typeof fetch!=="function"||typeof ReadableStream==="undefined"){
  root.textContent="This browser lacks the secure APIs required for a live Reader. Ask the Master for a private offline Reader copy.";return;
 }
 // Reject engines that silently decode malformed UTF-8 despite fatal:true.
 let fatal=false;try{new TextDecoder("utf-8",{fatal:true}).decode(new Uint8Array([0xc0,0x80]))}catch{fatal=true}
 if(!fatal){root.textContent="Secure Reader text validation is unavailable on this browser.";return;}
 function define(target:object,key:string,value:unknown){if(!(key in target))Object.defineProperty(target,key,{value,writable:true,configurable:true});}
 define(window,"globalThis",window);
 define(Object,"hasOwn",(o:object,key:PropertyKey)=>Object.prototype.hasOwnProperty.call(o,key));
 define(Array.prototype,"at",function(this:unknown[],index:number){const n=Math.trunc(Number(index))||0;return this[n<0?this.length+n:n]});
 define(String.prototype,"replaceAll",function(this:string,search:string|RegExp,replacement:string|((...args:unknown[])=>string)){
  const value=String(this);if(search instanceof RegExp){if(!search.global)throw TypeError("Global regular expression required");return value.replace(search,replacement as string);}
  const escaped=String(search).replace(/[.*+?^${}()|[\]\\]/g,"\\$&");return value.replace(new RegExp(escaped,"g"),replacement as string);
 });
 define(AbortSignal.prototype,"throwIfAborted",function(this:AbortSignal){if(this.aborted)throw new DOMException("Aborted","AbortError")});
 // Only the read-only compatibility entry loads this module. No Master or
 // Player compatibility is implied. Secure crypto is exercised by admission.
 const {mountCompatReader}=await import("./reader-compat.ts");
 mountCompatReader(root);
}
