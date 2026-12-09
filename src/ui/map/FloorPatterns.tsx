import type {FloorSurface} from "../../domain/map/contracts";
import {floorSurfaceKey,FLOOR_SURFACE_LIMITS} from "../../domain/map/floor-surface";
export function visibleFloorSurfaces(items:readonly {surface?:FloorSurface}[],worldPerPixel:number){
 const result=new Map<string,FloorSurface>();
 if(!(worldPerPixel>0&&Number.isFinite(worldPerPixel)))return result;
 for(const {surface:s} of items)if(s&&s.moduleMm/worldPerPixel>=12&&(s.intensityPermille??FLOOR_SURFACE_LIMITS.defaultIntensity)>0)result.set(floorSurfaceKey(s),s);
 return result;
}
/** Fixed normalized motifs; world-space period, not tied to viewport or grid.
 * Rendering only. No user-authored SVG, randomness or per-tile DOM. */
export function FloorPatternDefinition({id,surface:s,ink}:{id:string;surface:FloorSurface;ink:string}){
 const m=s.moduleMm,opacity=(s.intensityPermille??FLOOR_SURFACE_LIMITS.defaultIntensity)/1000;
 const strokeWidth=1.5;
 const path=s.pattern==="slabs"?"M0 0H100V100":
 s.pattern==="brick"?"M0 0H100M0 50H100M0 0V50M50 50V100":
 s.pattern==="parquet"?"M0 0H100M0 25H100M0 50H100M0 75H100M0 0V25M50 25V50M0 50V75M50 75V100":
 s.pattern==="grating"?"M0 0H100V100M25 0V100M50 0V100M75 0V100M0 50H100":
 s.pattern==="earth"?"M11 19l9 3M57 12l10 -2M32 58l12 -4M79 72l9 5M8 88l7 -2":
 s.pattern==="sand"?"M0 24Q25 12 50 24T100 24M0 74Q25 62 50 74T100 74":
 s.pattern==="rock"?"M0 0L40 0 58 22 100 0M0 64L28 48 58 22 70 76 100 64M28 48L0 0M70 76L40 100M100 64L100 100":
 "M0 0H100V100H0ZM0 50H100M50 0V100M0 0L50 50 100 0M0 100L50 50 100 100";
 return <pattern id={id} data-floor-pattern={s.pattern} patternUnits="userSpaceOnUse" x={0} y={0} width={m} height={m} viewBox="0 0 100 100" patternTransform={`rotate(${s.angleDeg})`}>
  <path d={path} fill="none" stroke={ink} strokeWidth={strokeWidth} opacity={opacity} strokeLinejoin="round"/>
 </pattern>;
}
