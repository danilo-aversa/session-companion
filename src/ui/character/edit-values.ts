/** UI parsing only. The domain remains authoritative for all rules and persistence. */
export function parseIntegerDraft(text:string,min:number,max:number):number|null{
 if(!/^-?\d+$/.test(text))return null;
 const n=Number(text);
 return Number.isSafeInteger(n)&&n>=min&&n<=max?n:null;
}
export function formatModifier(value:number|null):string|null{
 return value===null?null:value>=0?"+"+value:String(value);
}
export function resourcePercent(current:number,max:number):number{
 if(!Number.isFinite(current)||!Number.isFinite(max)||max<=0)return 0;
 return Math.max(0,Math.min(100,current/max*100));
}
export function parseHpDraft(current:string,max:string,temp:string,limit:number):{current:number;max:number;temp:number}|null{
 const maximum=parseIntegerDraft(max,0,limit);
 if(maximum===null)return null;
 const now=parseIntegerDraft(current,0,maximum),temporary=parseIntegerDraft(temp,0,limit);
 return now===null||temporary===null?null:{current:now,max:maximum,temp:temporary};
}

/** Step toward the editable range. A null/invalid draft never becomes zero. */
export function stepIntegerValue(base:number|null,min:number,max:number,delta:-1|1):number|null{
 if(base===null||!Number.isSafeInteger(base)||!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min>max||(delta<0?base<=min:base>=max))return null;
 return Math.max(min,Math.min(max,base+delta));
}
