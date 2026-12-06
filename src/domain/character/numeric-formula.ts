/** Closed numeric grammar: no JavaScript, dice, property access, macros or arbitrary calls.
 * References are exact keys provided by the caller; unknown keys stay unresolved. */
type Token={kind:"number"|"reference"|"name"|"symbol";value:string};
export type NumericReferences=Readonly<Record<string,number|null>>;
const LIMIT=1000000,MAX_TOKENS=96,MAX_DEPTH=16;
function tokenize(source:string):Token[]{
 if(source.length>256)throw Error("Expression too long");
 const tokens:Token[]=[];let i=0;
 while(i<source.length){
  const tail=source.slice(i);if(/^\s/.test(tail)){i++;continue;}
  const number=/^(?:0|[1-9]\d*)(?:\.\d{1,4})?/.exec(tail);
  const reference=/^@(?:prof|details\.level|abilities\.[a-z]{3}\.(?:mod|value)|classes\.[a-z0-9-]+\.levels|scale\.[a-z0-9-]+\.[a-z0-9-]+)(?![A-Za-z0-9_.])/.exec(tail);
  const name=/^[A-Za-z]+/.exec(tail);
  const token:Token=number?{kind:"number",value:number[0]}:reference?{kind:"reference",value:reference[0]}:name?{kind:"name",value:name[0]}:/^[()+*/,-]/.test(tail)?{kind:"symbol",value:tail[0]!}:(()=>{throw Error("Unsupported token");})();
  tokens.push(token);i+=token.value.length;if(tokens.length>MAX_TOKENS)throw Error("Expression token budget");
 }
 return tokens;
}
function bounded(v:number){if(!Number.isFinite(v)||Math.abs(v)>LIMIT)throw Error("Numeric bound exceeded");return v;}
export function numericFormula(raw:unknown,references:NumericReferences):number|null{
 if(typeof raw==="number")return Number.isSafeInteger(raw)&&Math.abs(raw)<=LIMIT?raw:null;
 if(typeof raw!=="string"||!raw.trim())return null;
 try{
  const tokens=tokenize(raw);let i=0;
  const consume=(v:string)=>tokens[i]?.value===v?(i++,true):false;
  const expect=(v:string)=>{if(!consume(v))throw Error("Missing "+v);};
  function primary(depth:number):number{
   if(depth>MAX_DEPTH)throw Error("Expression nesting budget");
   if(consume("+"))return primary(depth+1);
   if(consume("-"))return bounded(-primary(depth+1));
   if(consume("(")){const n=expr(depth+1);expect(")");return n;}
   const t=tokens[i++];if(!t)throw Error("Missing value");
   if(t.kind==="number")return bounded(Number(t.value));
   if(t.kind==="reference"){if(!Object.hasOwn(references,t.value)||references[t.value]===null||references[t.value]===undefined)throw Error("Unknown reference");return bounded(references[t.value]!);}
   if(t.kind==="name"&&["min","max","floor","ceil","round"].includes(t.value)){
    expect("(");const args=[expr(depth+1)];while(consume(",")){if(args.length>=8)throw Error("Too many arguments");args.push(expr(depth+1));}expect(")");
    if(t.value==="min")return bounded(Math.min(...args));if(t.value==="max")return bounded(Math.max(...args));
    if(args.length!==1)throw Error("Unary function");
    return bounded(t.value==="floor"?Math.floor(args[0]!):t.value==="ceil"?Math.ceil(args[0]!):Math.round(args[0]!));
   }
   throw Error("Unsupported expression");
  }
  function term(depth:number){let n=primary(depth);while(tokens[i]?.value==="*"||tokens[i]?.value==="/"){const op=tokens[i++]!.value,v=primary(depth);if(op==="/"&&v===0)throw Error("Division by zero");n=bounded(op==="*"?n*v:n/v);}return n;}
  function expr(depth:number){let n=term(depth);while(tokens[i]?.value==="+"||tokens[i]?.value==="-"){const op=tokens[i++]!.value,v=term(depth);n=bounded(op==="+"?n+v:n-v);}return n;}
  const result=expr(0);return i===tokens.length&&Number.isSafeInteger(result)?result:null;
 }catch{return null;}
}
/** Only the grammar's explicit references are exposed for review/diagnostics. */
export function numericFormulaReferences(raw:string):string[]|null{try{return [...new Set(tokenize(raw).filter(t=>t.kind==="reference").map(t=>t.value))];}catch{return null;}}
