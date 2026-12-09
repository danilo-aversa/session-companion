/** Canonical B-01 source DTO. Integer millimetres, x right/y down/z up. */
export const MAP_LIMITS={coordinate:1000000,floors:16,elements:4096,points:65536,maps:32,ring:512,holes:16,segments:128,derived:65536,comparisons:2000000} as const;
export type Point={x:number;y:number};
export type Bounds={x:number;y:number;width:number;height:number};
export type CurveSegment={kind:"line";to:Point}|{kind:"quadratic";control:Point;to:Point}|{kind:"cubic";control1:Point;control2:Point;to:Point}|{kind:"arc";center:Point;to:Point;clockwise:boolean};
export type Geometry={kind:"rectangle";bounds:Bounds}|{kind:"polygon";outer:Point[];holes:Point[][]}|{kind:"circle";center:Point;radius:number}|{kind:"arc";start:Point;center:Point;end:Point;clockwise:boolean}|{kind:"path";start:Point;segments:CurveSegment[];closed:boolean};
export type ElementKind="room"|"wall"|"door"|"window"|"column"|"table"|"crate"|"bed"|"stairs"|"ramp"|"bridge"|"shaft"|"lift"|"vertical-opening"|"platform"|"barrier"|"mechanism"|"terrain"|"conduit";
export type Layer="architecture"|"openings"|"infrastructure"|"furnishing";
export type Material="stone"|"wood"|"metal"|"glass"|"neutral";
export type MapVariant = "masonry"|"brick"|"rock"|"fence"|"metal"|"hinged"|"bulkhead"|"gate"|"sliding"|"portcullis"|"sliding-wall"|"archway"|"parapet"|"balustrade"|"railing"|"lever"|"valve"|"pressure-plate"|"trap"|"generator"|"pump"|"panel"|"container"|"pipe"|"channel"|"duct"|"cable"|"boulder"|"stalagmite"|"stalactite"|"trunk";
/** Relative to the directed opening path, independent of host traversal. */
export interface DoorSwing {hinge:"start"|"end"|"both";side:"positive"|"negative";angleDeg:number;splitPermille?:number}
export type FloorPattern="slabs"|"brick"|"parquet"|"grating"|"earth"|"sand"|"rock"|"mosaic"|"water"|"magma"|"mud"|"rubble"|"arcane"|"chasm"|"ice"|"obsidian"|"vegetation"|"ash";
/** Semantic floor finish; module and orientation are world-space, never a game grid. */
export interface FloorSurface {pattern:FloorPattern;moduleMm:number;angleDeg:number;intensityPermille?:number}
/** One explicit straight flight: start is the lower end; end is the upper end. */
export type ArcaneState="latent"|"active"|"exhausted";
export interface ArcaneMotif {kind:"circle"|"seal"|"rune"|"portal"|"field";center:Point;radiusMm:number;angleMilliDeg:number;spokes:number}
export interface ArcanePolicy {initial:ArcaneState;public:boolean}
export interface CompiledArcaneEffect {initial:ArcaneState;z:number;height:number}
export interface PublicArcaneEffect {state:ArcaneState;z:number;height:number}
export interface TerrainSlope {start:Point;end:Point;contours:number}
export interface CompiledTerrainSlope extends TerrainSlope {bottomZ:number;riseMm:number}
export interface BasinPolicy {initialDepthMm:number;drySurface:FloorSurface;profiles?:{depthMm:number;geometry:Geometry}[]}
export interface CompiledBasin {bottomZ:number;maxDepthMm:number;initialDepthMm:number;drySurface:FloorSurface;profiles?:{depthMm:number;shape:CompiledShape}[]}
export interface StairFlight {start:Point;end:Point;widthMm:number;steps:number}
/** Ordered flights and explicit intermediate landings; rises sum to element height. */
export interface SpiralStair {center:Point;innerRadiusMm:number;outerRadiusMm:number;startMilliDeg:number;sweepMilliDeg:number;steps:number}
export interface StairRoute {flights:(StairFlight&{riseMm:number})[];landings:{outer:Point[]}[]}
/** Immutable private door policy. Omission means unlocked and ordinary disclosure. */
export interface DoorPolicy {initiallyLocked:boolean;concealed:boolean}
/** Immutable motion geometry. Start is the fixed end of the deployed deck. */
export type BridgeMotion={start:Point;end:Point;widthMm:number}&({kind:"retract";stowedPermille:number}|{kind:"drawbridge";raisedAngleDeg:number}|{kind:"rotate";angleDeg:number}|{kind:"translate";stowedStart:Point});
export type MechanismState="rest"|"engaged"|"closed"|"partial"|"open"|"released"|"pressed"|"armed"|"triggered"|"disarmed"|"off"|"on"|"fault"|"idle"|"active"|"empty"|"full";
export type LiftStop="lower"|"upper";
export type ConduitPort="start"|"end"|"body"|"machine";
export type ConduitMedium="pipe"|"channel"|"duct"|"cable";
export interface MechanismPort {id:string;point:Point;z:number;height:number;thicknessMm:number;medium:ConduitMedium;role:"input"|"output"|"bidirectional"}
export type ConduitLink={elementId:string;port:"start"|"end"|"body";riserApertures?:string[]}|{elementId:string;port:"machine";portId:string};
export type ConduitLinks=Partial<Record<"start"|"end",ConduitLink>>;
export interface HatchPolicy {connectionId:string;initiallyOpen:boolean}
/** The authored initial cabin stop; absent means the legacy static lift. */
export interface MapElement {id:string;kind:ElementKind;label:string;regionId:string;geometry:Geometry;z:number;height:number;material:Material;variant?:MapVariant;swing?:DoorSwing;surface?:FloorSurface;stair?:StairFlight;stairRoute?:StairRoute;spiralStair?:SpiralStair;thicknessMm?:number;doorPolicy?:DoorPolicy;bridgeMotion?:BridgeMotion;bridgeClearance?:Geometry;mechanismPublic?:boolean;mechanismInitial?:MechanismState;liftInitial?:LiftStop;liftInitialFloorId?:string;hatchPolicy?:HatchPolicy;conduitLinks?:ConduitLinks;mechanismPorts?:MechanismPort[];basin?:BasinPolicy;terrainSlope?:TerrainSlope;arcaneMotif?:ArcaneMotif;arcaneEffect?:ArcanePolicy;host?:{wallId:string;start:number;end:number};locationId?:string}
export interface Region {id:string;label:string;geometry:Geometry;isolated:boolean;locationId?:string}
export interface MapFloor {id:string;label:string;elevation:number;height:number;bounds:Bounds;regions:Region[];elements:MapElement[]}
export interface Endpoint {floorId:string;regionId:string;point:Point}
export interface Connection {id:string;kind:"door"|"passage"|"stairs"|"ramp"|"bridge"|"shaft"|"lift";from:Endpoint;to:Endpoint;elementId:string}
export interface MapDocument {schemaVersion:1|2;id:string;title:string;gridMm:number;floors:MapFloor[];connections:Connection[]}
export interface MapDescriptor {id:string;title:string;path:string}
export interface MapLink {mapId:string;floorId:string;regionId:string}
export interface CompiledShape {closed:boolean;outer:Point[];holes:Point[][];bounds:Bounds}
/** Derived absolute occupied extrusion, only for declared solid element kinds. */
export interface SolidExtent {z:number;height:number}
/** Centerline-referenced physical section; never a screen-space paint width. */
export interface PhysicalSection extends SolidExtent {thicknessMm:number}
export interface CompiledElement {id:string;kind:ElementKind;layer:Layer;label:string;regionId:string;shape:CompiledShape;material:Material;variant?:MapVariant;swing?:DoorSwing;surface?:FloorSurface;stair?:StairFlight;stairRoute?:StairRoute;spiralStair?:SpiralStair;volume?:SolidExtent;section?:PhysicalSection;bridgeMotion?:BridgeMotion;liftInitial?:LiftStop;liftStop?:LiftStop;liftInitialFloorId?:string;liftLandingFloorId?:string;hatchPolicy?:HatchPolicy;basin?:CompiledBasin;terrainSlope?:CompiledTerrainSlope;arcaneMotif?:ArcaneMotif;arcaneEffect?:CompiledArcaneEffect;mechanismInitial?:MechanismState;liquidSurfaceZ?:number;riserEnds?:("start"|"end")[]}
export interface CompiledFloor {id:string;label:string;elevation:number;bounds:Bounds;regions:{id:string;label:string;shape:CompiledShape}[];elements:CompiledElement[]}
export interface MapScope {id:string;revision:string;mapId:string;sessionId:string}
export interface Camera {bounds:Bounds}
export interface MapSessionState {scope:MapScope;version:number;selectedFloorId:string;revealed:string[];openDoors?:string[];lockOverrides?:string[];discoveredDoors?:string[];stowedBridges?:string[];liftOverrides?:string[];liftFloorOverrides?:{liftId:string;floorId:string}[];hatchOverrides?:string[];basinDepthOverrides?:{basinId:string;depthMm:number}[];mechanismOverrides?:{mechanismId:string;state:MechanismState}[];arcaneOverrides?:{effectId:string;state:ArcaneState}[];blackout:boolean;projectedFloorId:string;camera:Camera|null}
export type MapAction={kind:"select-floor";floorId:string}|{kind:"reveal"|"hide";floorId:string;regionId:string}|{kind:"set-door";doorId:string;open:boolean}|{kind:"set-door-lock";doorId:string;locked:boolean}|{kind:"set-door-discovery";doorId:string;discovered:boolean}|{kind:"set-bridge";bridgeId:string;stowed:boolean}|{kind:"set-lift";liftId:string;stop:LiftStop}|{kind:"set-lift-floor";liftId:string;floorId:string}|{kind:"set-hatch";hatchId:string;open:boolean}|{kind:"set-basin-depth";basinId:string;depthMm:number}|{kind:"set-mechanism-state";mechanismId:string;state:MechanismState}|{kind:"set-arcane-state";effectId:string;state:ArcaneState}|{kind:"reset"}|{kind:"blackout";value:boolean}|{kind:"send";floorId:string;camera:Camera|null};
export interface ProjectionShape {kind:ElementKind;layer:Layer;shape:CompiledShape;material:Material;variant?:MapVariant;swing?:DoorSwing;surface?:FloorSurface;stair?:StairFlight;stairRoute?:StairRoute;spiralStair?:SpiralStair;volume?:SolidExtent;section?:PhysicalSection;bridgeMotion?:BridgeMotion;bridgeStowed?:true;hatchState?:"open"|"closed";liquidSurfaceZ?:number;terrainSlope?:CompiledTerrainSlope;arcaneMotif?:ArcaneMotif;arcaneEffect?:PublicArcaneEffect;riserEnds?:("start"|"end")[];mechanismState?:MechanismState;outline?:false;doorOpen?:true}
export interface ProjectionDTO {schemaVersion:1|2;version:number;blackout:boolean;bounds:Bounds|null;gridMm:number;shapes:ProjectionShape[]}
export interface MapStateStore {get(scope:MapScope,map:MapDocument):Promise<MapSessionState>;apply(scope:MapScope,map:MapDocument,expectedVersion:number,action:MapAction):Promise<MapSessionState>;close():void}
export const regionKey=(floorId:string,regionId:string)=>JSON.stringify([floorId,regionId]);
export const scopeKey=(scope:MapScope)=>JSON.stringify([scope.id,scope.revision,scope.mapId,scope.sessionId]);
export const LAYERS:Record<ElementKind,Layer>={room:"architecture",wall:"architecture",door:"openings",window:"openings",column:"architecture",table:"furnishing",crate:"furnishing",bed:"furnishing",stairs:"infrastructure",ramp:"infrastructure",bridge:"infrastructure",shaft:"infrastructure",lift:"infrastructure","vertical-opening":"infrastructure",platform:"architecture",barrier:"architecture",mechanism:"infrastructure",terrain:"architecture",conduit:"infrastructure"};
