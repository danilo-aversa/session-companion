import {type MapDocument,type MapSessionState,type ProjectionDTO,type ProjectionShape,type Bounds} from "./contracts.ts";
import {validateMap,compileFloor} from "./geometry.ts";
import {validateMapState} from "./state.ts";
import {intersectBounds,envelope} from "./values.ts";
import {validateProjectionDTO} from "./projection-dto.ts";
export {validateProjectionDTO} from "./projection-dto.ts";
export const blackoutProjection=(version=0):ProjectionDTO=>({schemaVersion:1,version,blackout:true,bounds:null,gridMm:1000,shapes:[]});
/** Only disclosed regions and registry geometry; no source ids/labels/bounds/metadata. */
export function projectMap(source:MapDocument,state:MapSessionState):ProjectionDTO{
 const map=validateMap(source),s=validateMapState(state,state.scope,map);if(s.blackout)return blackoutProjection(s.version);
 const floor=compileFloor(map,s.projectedFloorId,new Set(s.revealed));if(!floor.regions.length)return blackoutProjection(s.version);
 const shapes:ProjectionShape[]=[];
 const roomRegions=new Set(floor.elements.filter(e=>e.kind==="room").map(e=>e.regionId));
 for(const region of floor.regions)if(!roomRegions.has(region.id))shapes.push({kind:"room",layer:"architecture",shape:region.shape,material:"neutral"});
 for(const e of floor.elements)shapes.push({kind:e.kind,layer:e.layer,shape:e.shape,material:e.material});
 const corners=floor.regions.flatMap(r=>{const b=r.shape.bounds;return [{x:b.x,y:b.y},{x:b.x+b.width,y:b.y+b.height}];});const disclosed:Bounds=envelope(corners);
 const view=s.camera?intersectBounds(s.camera.bounds,disclosed):disclosed;if(!view||!shapes.length)return blackoutProjection(s.version);
 return validateProjectionDTO({schemaVersion:1,version:s.version,blackout:false,bounds:view,gridMm:map.gridMm,shapes});
}
