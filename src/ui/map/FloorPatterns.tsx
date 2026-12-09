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
 s.pattern==="water"?"M0 25Q25 12 50 25T100 25M0 75Q25 62 50 75T100 75":
 s.pattern==="magma"?"M0 15L28 35 48 20 75 55 100 35M28 35L17 78 44 100M75 55L65 86 100 95":
 s.pattern==="mud"?"M9 15q12 -8 24 0M55 38q12 8 24 0M25 67q14 -9 28 0M77 84h9":
 s.pattern==="rubble"?"M12 16l18 -5 11 15 -12 14Z M62 12l18 13 -8 19 -19 -8Z M28 65l20 -8 17 20 -28 12Z":
 s.pattern==="arcane"?"M50 0L100 50 50 100 0 50ZM50 25L75 50 50 75 25 50Z":
 s.pattern==="ice"?"M15 20L45 20 60 45 90 45M45 20L55 0M60 45L40 80 50 100M40 80L0 75":
 s.pattern==="obsidian"?"M5 10L45 0 62 32 30 55 5 10M62 32L100 50 65 100 30 55M30 55L0 75":
 s.pattern==="vegetation"?"M20 30V12M20 23L12 16M20 24L28 17M70 70V50M70 62L60 55M70 62L81 53M35 85L41 77":
 s.pattern==="ash"?"M12 16l2 1M45 25l4 -1M81 12h3M20 55l5 2M65 70l3 2M12 88l4 -1M85 92h3":
 s.pattern==="chasm"?"M0 0L100 100M-50 0L50 100M50 0L150 100":
 "M0 0H100V100H0ZM0 50H100M50 0V100M0 0L50 50 100 0M0 100L50 50 100 100";
 return <pattern id={id} data-floor-pattern={s.pattern} patternUnits="userSpaceOnUse" x={0} y={0} width={m} height={m} viewBox="0 0 100 100" patternTransform={`rotate(${s.angleDeg})`}>
  <path d={path} fill="none" stroke={ink} strokeWidth={strokeWidth} opacity={opacity} strokeLinejoin="round"/>
 </pattern>;
}
