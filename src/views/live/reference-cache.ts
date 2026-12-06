/** Bounded session-local reference cache. Coalesce identical requests, avoid
 * saturating the relay with concurrent detail reads, and never cache failures. */
export class ReferenceInterrupted extends Error{constructor(){super("Reference no longer available");this.name="ReferenceInterrupted";}}
export class ReferenceCache<T>{
 private readonly values=new Map<string,{value:T;weight:number}>();
 private readonly pending=new Map<string,Promise<T>>();
 private tail:Promise<unknown>=Promise.resolve();
 private weight=0;
 private generation=0;
 constructor(private readonly maxWeight=1024*1024,private readonly maxEntries=128,private readonly maxPending=24){}
 clear(){this.generation++;this.values.clear();this.pending.clear();this.weight=0;this.tail=Promise.resolve();}
 read(key:string,load:()=>Promise<T>,eligible:()=>boolean=()=>true):Promise<T>{
  if(!eligible())return Promise.reject(new ReferenceInterrupted());
  const value=this.values.get(key);if(value){this.values.delete(key);this.values.set(key,value);return Promise.resolve(value.value);}
  const prior=this.pending.get(key);if(prior)return prior;
  if(this.pending.size>=this.maxPending)return Promise.reject(Error("Too many reference requests. Reopen this detail."));
  const generation=this.generation;
  const task=this.tail.catch(()=>{}).then(async()=>{
   if(generation!==this.generation||!eligible())throw new ReferenceInterrupted();
   let result:T;try{result=await load();}catch(e){if(generation!==this.generation||!eligible())throw new ReferenceInterrupted();throw e;}
   if(generation!==this.generation||!eligible())throw new ReferenceInterrupted();
   // UTF-16 upper bound; includes potentially long cache keys.
   const weight=2*(key.length+JSON.stringify(result).length);
   if(weight<=this.maxWeight){while(this.values.size&&(this.weight+weight>this.maxWeight||this.values.size>=this.maxEntries)){
    const first=this.values.keys().next().value!;this.weight-=this.values.get(first)!.weight;this.values.delete(first);
   }this.values.set(key,{value:result,weight});this.weight+=weight;}
   return result;
  });
  this.pending.set(key,task);this.tail=task;
  void task.then(()=>{if(this.pending.get(key)===task)this.pending.delete(key);},()=>{if(this.pending.get(key)===task)this.pending.delete(key);});
  return task;
 }
}
