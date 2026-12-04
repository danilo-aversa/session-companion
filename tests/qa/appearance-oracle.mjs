// Independent color and time oracles. Browser-computed CSS colors use rgb/rgba.
// Unsupported color spaces or backgrounds must remain explicitly unresolved.
export function rgba(value){
  if(typeof value!=="string")return null;
  if(value==="transparent")return [0,0,0,0];
  const m=value.match(/^rgba?\(\s*([\d.]+)\s*(?:,\s*|\s+)([\d.]+)\s*(?:,\s*|\s+)([\d.]+)(?:\s*(?:,\s*|\/\s*)([\d.]+%?))?\s*\)$/i);
  if(!m)return null;
  const rgb=m.slice(1,4).map(Number);
  const a=m[4]===undefined?1:m[4].endsWith("%")?Number(m[4].slice(0,-1))/100:Number(m[4]);
  if(rgb.some(x=>!Number.isFinite(x)||x<0||x>255)||!Number.isFinite(a)||a<0||a>1)return null;
  return [...rgb,a];
}
export function composite(front,back){
  const alpha=front[3]+back[3]*(1-front[3]);
  if(!alpha)return [0,0,0,0];
  return [...front.slice(0,3).map((v,i)=>(v*front[3]+back[i]*back[3]*(1-front[3]))/alpha),alpha];
}
function luminance(color){
  const c=color.slice(0,3).map(v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;});
  return c[0]*.2126+c[1]*.7152+c[2]*.0722;
}
export function contrastRatio(a,b){
  const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
export function textContrast(sample){
  const fg=rgba(sample.color);
  if(!fg)return {status:"REVIEW",reason:"unsupported foreground color"};
  if(sample.layers.some(layer=>layer.group))return {status:"REVIEW",reason:"group opacity/filter/blend affects foreground even through opaque backgrounds"};
  let background=[0,0,0,0];
  // Layers are nearest-first. A fully opaque layer shields all behind it.
  for(const layer of sample.layers){
    if(layer.complex)return {status:"REVIEW",reason:"gradient/image/filter/blend or group opacity in actual paint stack"};
    const color=rgba(layer.background);
    if(!color)return {status:"REVIEW",reason:"unsupported background color"};
    background=composite(background,color);
    if(background[3]>=.999999)break;
  }
  if(background[3]<.999999)return {status:"REVIEW",reason:"no known opaque backdrop"};
  const ratio=contrastRatio(composite(fg,background),background);
  const large=sample.fontSize>=24||(sample.fontSize>=18.667&&sample.fontWeight>=700);
  const minimum=large?3:4.5;
  return {status:ratio>=minimum?"PASS":"FAIL",ratio,minimum};
}
export function seconds(value){
  if(typeof value!=="string")return null;
  const m=value.trim().match(/^(-?[\d.]+)(ms|s)$/);
  if(!m||!Number.isFinite(Number(m[1])))return null;
  return Number(m[1])/(m[2]==="ms"?1000:1);
}
export function motionBudget(style){
  const split=s=>String(s??"").split(",").map(x=>x.trim());
  const durations=split(style.transitionDuration).map(seconds),delays=split(style.transitionDelay).map(seconds);
  const properties=split(style.transitionProperty);
  const names=split(style.animationName),ad=split(style.animationDuration).map(seconds),al=split(style.animationDelay).map(seconds),counts=split(style.animationIterationCount);
  let transition=0,animation=0,infinite=false,unknown=false;
  for(let i=0;i<properties.length;i++){
    if(properties[i]==="none")continue;
    const d=durations[i%durations.length],delay=delays[i%delays.length];
    if(d===null||delay===null){unknown=true;continue;}
    transition=Math.max(transition,d+Math.max(0,delay));
  }
  for(let i=0;i<names.length;i++){
    if(names[i]==="none")continue;
    const d=ad[i%ad.length],delay=al[i%al.length],count=counts[i%counts.length];
    if(d===null||delay===null){unknown=true;continue;}
    if(count==="infinite"&&d>0){infinite=true;continue;}
    const n=Number(count);
    if(!Number.isFinite(n)||n<0){unknown=true;continue;}
    animation=Math.max(animation,d*n+Math.max(0,delay));
  }
  return {transition,animation,infinite,unknown};
}
