/** Independent bounded HTML-to-text reader. Never constructs DOM or loads assets.
 * Unknown/invalid markup is fail-closed in public mode. Links retain labels only.
 */
const voidTags=new Set("area base br col embed hr img input link meta param source track wbr".split(" "));
const allowedTags=new Set("a abbr b blockquote br caption code col colgroup dd del details div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i li mark ol p pre s section small span strong sub summary sup table tbody td th thead tfoot tr u ul img".split(" "));
const unsafeTags=new Set("script style iframe object embed template svg math form button input select textarea audio video".split(" "));
const blockTags=new Set("p div section blockquote h1 h2 h3 h4 h5 h6 ul ol dl dt dd tr table pre figure figcaption summary details".split(" "));
const entities:Record<string,string>={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",tab:"\t",newline:"\n",ndash:"–",mdash:"—",hellip:"…",rsquo:"’",lsquo:"‘",rdquo:"”",ldquo:"“",bull:"•"};
function decode(s:string):string{return s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,12});/gi,(whole,key:string)=>{
 if(key.startsWith("#")){const n=key[1]?.toLowerCase()==="x"?parseInt(key.slice(2),16):parseInt(key.slice(1),10);return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):"�";}
 return entities[key.toLowerCase()]??whole;
});}
export function inertText(s:string):string {
 return decode(s).replace(/@[a-z][\w.-]*\[[^\]\r\n]*\](?:\{([^}\r\n]*)\})?/gi,(_whole,label:string|undefined)=>label??"Reference")
  .replace(/\[\[[^\]\r\n]*\]\](?:\{([^}\r\n]*)\})?/g,(_whole,label:string|undefined)=>label??"Roll reference")
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g," ").replace(/</g,"‹").replace(/>/g,"›");
}
function attributes(raw:string):Record<string,string>|null{
 const out:Record<string,string>=Object.create(null);let cursor=0;
 while(cursor<raw.length){const tail=raw.slice(cursor);if(!tail.trim()||/^\s*\/\s*$/.test(tail))return out;
  const m=/^\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/.exec(tail);
  if(!m)return null;const key=m[1]!.toLowerCase();if(Object.hasOwn(out,key))return null;
  out[key]=decode(m[2]??m[3]??m[4]??"");cursor+=m[0].length;
 }
 return out;
}
export function descriptionText(input:unknown,publicOnly:boolean):string{
 if(typeof input!=="string"||!input)return "";
 // A description can be longer than the display budget; originals are preserved by the archive.
 const source=input.slice(0,512*1024);const stack:{name:string;hidden:boolean}[]=[];let out="",i=0;
 const hidden=()=>stack.some(s=>s.hidden);
 const add=(text:string)=>{if(!hidden())out+=text;};
 const fail=()=>publicOnly?"":inertText(source.replace(/<[^>]*>/g," ")).slice(0,65536);
 while(i<source.length){
  const next=source.indexOf("<",i);
  if(next<0){add(source.slice(i));break;}
  add(source.slice(i,next));i=next;
  if(source.startsWith("<!--",i)){const end=source.indexOf("-->",i+4);if(end<0)return fail();i=end+3;continue;}
  let end=i+1,quote="";
  for(;end<source.length;end++){const c=source[end]!;if(quote){if(c===quote)quote="";}else if(c==='"'||c==="'")quote=c;else if(c===">")break;else if(c==="<")return fail();}
  if(end>=source.length)return fail();
  const raw=source.slice(i+1,end);i=end+1;
  const tag=/^(\/?)([a-z][a-z0-9:-]*)([\s\S]*)$/i.exec(raw);if(!tag)return fail();
  const name=tag[2]!.toLowerCase(),closing=tag[1]==="/";
  if(closing){if(tag[3]!.trim()||voidTags.has(name)||stack.at(-1)?.name!==name)return fail();
   const wasHidden=hidden();stack.pop();if(!wasHidden&&(blockTags.has(name)||name==="li"))add("\n");if(!wasHidden&&(name==="td"||name==="th"))add(" | ");continue;
  }
  const attrs=attributes(tag[3]!);if(!attrs)return fail();
  if(publicOnly&&["class","style","data-visibility","aria-hidden"].some(k=>/&(?:#|[a-z])/i.test(attrs[k]??"")))return fail();
  const classes=(attrs.class??"").toLowerCase().split(/\s+/);
  const privateTag=Object.hasOwn(attrs,"hidden")||Object.hasOwn(attrs,"inert")||/^true$/i.test(attrs["aria-hidden"]??"")||Object.hasOwn(attrs,"data-secret")||Object.hasOwn(attrs,"data-private")||["secret","private","gm-only","dm-only"].some(x=>classes.includes(x))||(Object.hasOwn(attrs,"data-visibility")&&!/^(public|player)$/i.test(attrs["data-visibility"]??""))||/display\s*:\s*none|visibility\s*:\s*hidden/i.test(attrs.style??"");
  const suppress=unsafeTags.has(name)||(publicOnly&&(privateTag||!allowedTags.has(name)));
  if(!suppress&&!hidden()){if(name==="li")add("\n• ");else if(blockTags.has(name)||name==="br"||name==="hr")add("\n");}
  if(!voidTags.has(name)){
   // HTML non-void self-closing tags are ambiguous; fail closed, never expose hidden content.
   if(/\/\s*$/.test(tag[3]!))return fail();
   stack.push({name,hidden:suppress});
   if(stack.length>128)return fail();
  }
 }
 if(stack.length)return fail();
 const result=inertText(out).replace(/\r\n?/g,"\n").replace(/[ \t]+/g," ").replace(/ *\n */g,"\n").replace(/\n{3,}/g,"\n\n").trim();
 const suffix="\n[Display limit reached; original retained privately.]";
 return result.length>65536?result.slice(0,65536-suffix.length)+suffix:result;
}
