import {type MapDocument,type MapSessionState,type ProjectionDTO,type ProjectionShape,type Bounds} from "./contracts.ts";
import {validateMap,compileFloor} from "./geometry.ts";
import {validateMapState} from "./state.ts";
import {intersectBounds,envelope} from "./values.ts";
import {validateProjectionDTO} from "./projection-dto.ts";
import {currentArcaneState} from "./arcane.ts";
import {currentMechanismState} from "./mechanism-state.ts";
import {resolveBasinElements} from "./basin.ts";
import {liftLandingKind} from "./lift-motion.ts";
import {hatchIsOpen} from "./hatch-policy.ts";
export {validateProjectionDTO} from "./projection-dto.ts";
export const blackoutProjection=(version=0):ProjectionDTO=>({schemaVersion:1,version,blackout:true,bounds:null,gridMm:1000,shapes:[]});
/** Only disclosed regions and registry geometry; no source ids/labels/bounds/metadata. */
export function projectMap(source:MapDocument,state:MapSessionState):ProjectionDTO{
 const map=validateMap(source),s=validateMapState(state,state.scope,map);if(s.blackout)return blackoutProjection(s.version);
 const floor=compileFloor(map,s.projectedFloorId,new Set(s.revealed),new Set(s.discoveredDoors??[]));if(!floor.regions.length)return blackoutProjection(s.version);
 const shapes:ProjectionShape[]=[];const openDoors=new Set(s.openDoors??[]),stowedBridges=new Set(s.stowedBridges??[]);
 const roomRegions=new Set(floor.elements.filter(e=>e.kind==="room").map(e=>e.regionId));
 // Only visible, compiled architecture may influence the public surface. No secret ids or labels.
 const explicit=new Set(floor.elements.filter(e=>e.kind==="wall"||e.kind==="door"||e.kind==="window").map(e=>e.regionId));
 for(const region of floor.regions)if(!roomRegions.has(region.id))shapes.push({kind:"room",layer:"architecture",shape:region.shape,material:"neutral",...(explicit.has(region.id)?{outline:false as const}:{})});
 for(const e of resolveBasinElements(floor.elements,s))shapes.push({kind:liftLandingKind(e,s),layer:e.layer,shape:e.shape,material:e.material,...(e.variant?{variant:e.variant}:{}),...(e.riserEnds?{riserEnds:e.riserEnds}:{}),...(e.terrainSlope?{terrainSlope:e.terrainSlope}:{}),...(e.arcaneMotif?{arcaneMotif:e.arcaneMotif}:{}),...(e.arcaneEffect?{arcaneEffect:{state:currentArcaneState(e,s)!,z:e.arcaneEffect.z,height:e.arcaneEffect.height}}:{}),...(e.mechanismInitial!==undefined?{mechanismState:currentMechanismState(e,s)!}:{}),...(e.hatchPolicy?{hatchState:hatchIsOpen(e.hatchPolicy,e.id,s)?"open" as const:"closed" as const}:{}),...(e.swing?{swing:e.swing}:{}),...(e.surface?{surface:e.surface}:{}),...(e.liquidSurfaceZ!==undefined?{liquidSurfaceZ:e.liquidSurfaceZ}:{}),...(e.stair?{stair:e.stair}:{}),...(e.stairRoute?{stairRoute:e.stairRoute}:{}),...(e.spiralStair?{spiralStair:e.spiralStair}:{}),...(e.bridgeMotion?{bridgeMotion:e.bridgeMotion,...(stowedBridges.has(e.id)?{bridgeStowed:true as const}:{})}:{}),...(e.volume?{volume:e.volume}:{}),...(e.section?{section:e.section}:{}),...(e.kind==="door"&&openDoors.has(e.id)?{doorOpen:true as const}:{}),...(e.kind==="room"&&explicit.has(e.regionId)?{outline:false as const}:{})});
 const corners=floor.regions.flatMap(r=>{const b=r.shape.bounds;return [{x:b.x,y:b.y},{x:b.x+b.width,y:b.y+b.height}];});const disclosed:Bounds=envelope(corners);
 const view=s.camera?intersectBounds(s.camera.bounds,disclosed):disclosed;if(!view||!shapes.length)return blackoutProjection(s.version);
 return validateProjectionDTO({schemaVersion:shapes.some(x=>x.variant!==undefined||x.swing!==undefined||x.surface!==undefined||x.stair!==undefined||x.stairRoute!==undefined||x.spiralStair!==undefined||x.bridgeMotion!==undefined||x.hatchState!==undefined||x.volume!==undefined||x.section!==undefined||x.kind==="barrier"||x.kind==="platform"||((x.kind==="door"||x.kind==="window")&&x.shape.outer.length>2)||x.outline===false||x.doorOpen===true)?2:1,version:s.version,blackout:false,bounds:view,gridMm:map.gridMm,shapes});
}
