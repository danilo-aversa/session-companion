// Independent, bounded QA oracles. Not a runtime geometry kernel.
export function orient(a,b,c){
 const x=BigInt(b[0])-BigInt(a[0]),y=BigInt(b[1])-BigInt(a[1]);
 const u=BigInt(c[0])-BigInt(a[0]),v=BigInt(c[1])-BigInt(a[1]);
 const n=x*v-y*u;return n===0n?0:n>0n?1:-1;
}
export function area2(ring){
 return ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+BigInt(p[0])*BigInt(q[1])-BigInt(q[0])*BigInt(p[1]);},0n);
}
const abs=n=>n<0n?-n:n;
export const polygonArea2=({outer,holes=[]})=>abs(area2(outer))-holes.reduce((s,h)=>s+abs(area2(h)),0n);
const on=(a,b,p)=>orient(a,b,p)===0&&p[0]>=Math.min(a[0],b[0])&&p[0]<=Math.max(a[0],b[0])&&p[1]>=Math.min(a[1],b[1])&&p[1]<=Math.max(a[1],b[1]);
export function segmentRelation(a,b,c,d){
 const x=orient(a,b,c),y=orient(a,b,d),u=orient(c,d,a),v=orient(c,d,b);
 if(x===0&&y===0&&u===0&&v===0){
  const axis=Math.abs(a[0]-b[0])>=Math.abs(a[1]-b[1])?0:1;
  const lo=Math.max(Math.min(a[axis],b[axis]),Math.min(c[axis],d[axis])),hi=Math.min(Math.max(a[axis],b[axis]),Math.max(c[axis],d[axis]));
  return hi<lo?"disjoint":hi===lo?"touch":"overlap";
 }
 if(x*y<0&&u*v<0)return "cross";
 if(on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b))return "touch";
 return "disjoint";
}
export const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
// Rectangle-only independent grid-cell integration; exact even on tiny slivers.
// Bounded by fixture count, never used on arbitrary map input.
export function rectBooleanArea2(a,b,operation){
 const xs=[...new Set([a.x,a.x+a.w,b.x,b.x+b.w])].sort((x,y)=>x-y),ys=[...new Set([a.y,a.y+a.h,b.y,b.y+b.h])].sort((x,y)=>x-y);
 let sum=0n;
 const inside=(x,y,r)=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h;
 for(let i=0;i<xs.length-1;i++)for(let j=0;j<ys.length-1;j++){
  const p=inside(xs[i],ys[j],a),q=inside(xs[i],ys[j],b);
  const selected=operation==="union"?p||q:operation==="intersection"?p&&q:operation==="difference"?p&&!q:operation==="xor"?p!==q:null;
  if(selected===null)throw Error("Unknown boolean operation");
  if(selected)sum+=2n*BigInt(xs[i+1]-xs[i])*BigInt(ys[j+1]-ys[j]);
 }
 return sum;
}
export function ringBounds(rings){
 const ps=rings.flat();if(!ps.length)throw Error("Empty bounds");
 return ps.reduce((b,[x,y])=>[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)],[Infinity,Infinity,-Infinity,-Infinity]);
}
export function maxArcChordError(points,center,radius){
 // For circular chords, midpoint of a chord is the minimum-radius point
 // only when endpoints lie on the circle. Check endpoint error separately.
 let radial=0,sagitta=0;
 for(let i=0;i<points.length;i++){
  const p=points[i];radial=Math.max(radial,Math.abs(Math.hypot(p[0]-center[0],p[1]-center[1])-radius));
  if(i){const q=points[i-1];const mx=(p[0]+q[0])/2-center[0],my=(p[1]+q[1])/2-center[1];sagitta=Math.max(sagitta,Math.abs(radius-Math.hypot(mx,my)));}
 }
 return {radial,sagitta};
}
export function canonicalRing(ring){
 // Only for comparing fixture output up to cyclic start/reversal; don't
 // use this to mask actual serialized-order nondeterminism (test separately).
 let r=ring.map(p=>[...p]);if(r.length>1&&r[0].every((v,i)=>v===r.at(-1)[i]))r.pop();
 if(area2(r)<0n)r.reverse();
 let k=0;for(let i=1;i<r.length;i++)if(r[i][0]<r[k][0]||(r[i][0]===r[k][0]&&r[i][1]<r[k][1]))k=i;
 return r.slice(k).concat(r.slice(0,k));
}
export function assertNoPrivateFields(dto,markers){
 const seen=new Set(),pending=[dto];
 while(pending.length){
  const x=pending.pop();
  if(typeof x==="string"){for(const m of markers)if(x.includes(m))throw Error("Private marker leaked: "+m);continue;}
  if(x===null||typeof x!=="object")continue;
  if(seen.has(x))throw Error("Non-tree DTO");seen.add(x);
  for(const [k,v] of Object.entries(x)){
   for(const m of markers)if(k.includes(m))throw Error("Private key leaked: "+m);
   pending.push(v);
  }
 }
}
