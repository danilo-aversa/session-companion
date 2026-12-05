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
