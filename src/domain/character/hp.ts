/** Manual HP bookkeeping only. No roll, attack resolution or death adjudication. */
export type CompleteHp = { current:number; max:number; temp:number };
export function adjustHp(hp:CompleteHp, amount:number, kind:"damage"|"heal"):CompleteHp {
 if (![hp.current,hp.max,hp.temp,amount].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000)||hp.current>hp.max) throw Error("Invalid HP adjustment");
 if(kind==="heal")return {...hp,current:Math.min(hp.max,hp.current+amount)};
 if(kind!=="damage")throw Error("Invalid adjustment kind");
 const absorbed=Math.min(hp.temp,amount);
 return {...hp,temp:hp.temp-absorbed,current:Math.max(0,hp.current-(amount-absorbed))};
}
