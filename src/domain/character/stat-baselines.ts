/** Explicit stored initiative and movement baselines; no general formula evaluation. */
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const array=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const n=(v:unknown,min:number,max:number):number|null=>{const x=typeof v==="string"&&/^-?(0|[1-9][0-9]{0,5})$/.test(v)?Number(v):v;return typeof x==="number"&&Number.isSafeInteger(x)&&x>=min&&x<=max?x:null;};
const literal=(v:unknown)=>v==null||v===""?0:n(v,-100,100);
const empty=(v:unknown)=>v==null||v===""||v==="{}"||typeof v==="object"&&!Array.isArray(v)&&Object.keys(obj(v)).length===0;
function activeEffects(root:Record<string,unknown>){return [...array(root.effects).map(e=>({e,item:null as Record<string,unknown>|null})),...array(root.items).flatMap(raw=>{const item=obj(raw);return array(item.effects).filter(e=>read(e,"transfer")===true&&read(e,"type")!=="enchantment").map(e=>({e,item}));})].filter(({e})=>read(e,"disabled")!==true&&read(e,"duration","expired")!==true);}
export function foundryInitiativeBonus(value:unknown,level:number):number|null{
 const root=obj(value),system=obj(root.system),init=obj(read(system,"attributes","init")),flags=obj(read(root,"flags","dnd5e"));
 if(init.ability!==undefined&&init.ability!==null&&init.ability!==""&&init.ability!=="dex"||flags.remarkableAthlete===true||flags.jackOfAllTrades===true||level<1||level>20)return null;
 const terms=[read(init,"roll","bonus"),read(system,"rolls","ability","check","bonus"),read(system,"bonuses","abilities","check"),read(system,"abilities","dex","check","roll","bonus"),read(system,"attributes","quality","value")].map(literal);
 if(terms.some(t=>t===null))return null;
 for(const {e} of activeEffects(root))for(const raw of array(read(e,"system","changes"))){const key=read(raw,"key");if(typeof key!=="string"||/^system\.(attributes\.init|attributes\.quality|abilities\.dex|rolls\.ability\.check|bonuses\.abilities\.check)|^flags\.dnd5e/.test(key))return null;}
 const bonus=(terms as number[]).reduce((a,b)=>a+b,0)+(flags.initiativeAlert===true?2+Math.floor((level-1)/4):0);
 return bonus>=-100&&bonus<=100?bonus:null;
}
export function foundryWalkingBaseline(value:unknown):{value:number;units:string|null}|null{
 const root=obj(value),system=obj(root.system),movement=obj(read(system,"attributes","movement")),items=array(root.items).map(obj),species=items.find(i=>i._id===read(system,"details","race")&&i.type==="race"),speciesMovement=obj(read(species,"system","movement"));
 const explicit=read(movement,"speeds","walk")??movement.walk,base=n(explicit??read(speciesMovement,"speeds","walk"),0,1000000);if(base===null)return null;
 const unit=movement.units??speciesMovement.units,units=unit==="ft"||unit==="m"?unit:null;
 let total=base;
 for(const {e,item} of activeEffects(root))for(const raw of array(read(e,"system","changes"))){const c=obj(raw);if(typeof c.key!=="string")return null;if(!/^system\.attributes\.movement(?:\.|$)/.test(c.key))continue;
  if(c.key!=="system.attributes.movement.walk"&&c.key!=="system.attributes.movement.speeds.walk")return null;
  const amount=literal(c.value);if(amount===null||c.type!=="add"||c.phase!=="initial"||c.priority!=null||!empty(c.conditions)||!empty(read(e,"system","conditions"))||read(e,"type")!=="base"||read(e,"system","magical")===true||read(e,"duration","value")!=null||read(e,"duration","expiry")!=null||item&&!['feat','class','subclass','race','background'].includes(String(item.type))||read(e,"flags","dnd5e","dependentOn")!=null)return null;
  total+=amount;
 }
 return total>=0&&total<=1000000?{value:total,units}:null;
}
