import type {InteractionDocument} from "../session-tools/contracts.ts";
import type {MapDescriptor,MapDocument,MapLink} from "../map/contracts.ts";
/** A-01 native adventure shared contract. No rendering, execution or remote IO. */
export const MIB=1024*1024;
export const LIMITS={archive:32*MIB,total:64*MIB,entries:512,text:MIB,asset:8*MIB,library:64*MIB,revisions:64,backup:72*MIB,positions:MIB} as const;
export const ENTITY_TYPES=["location","npc","encounter","clue","objective","handout","lore"] as const;
export const SEMANTICS=["read-aloud","dm-note","check","encounter","secret","handout"] as const;
export type EntityType=typeof ENTITY_TYPES[number];
export type SemanticKind=typeof SEMANTICS[number];
export type Visibility="private"|"public";
export type AssetMedia="image/png"|"image/jpeg"|"image/webp";
export interface RevisionKey {id:string;revision:string}
export interface ChapterDescriptor {id:string;title:string;path:string}
export interface EntityDescriptor {id:string;type:EntityType;path:string}
export interface AssetDescriptor {id:string;path:string;mediaType:AssetMedia;visibility:Visibility}
interface ManifestBase extends RevisionKey {format:"session-companion-adventure";title:string;summary:string;chapters:ChapterDescriptor[];entities:EntityDescriptor[];assets:AssetDescriptor[]}
export type PackageManifest=ManifestBase & ({schemaVersion:1;maps?:never;interactions?:never}|{schemaVersion:2;maps:MapDescriptor[];interactions?:never}|{schemaVersion:3;maps:MapDescriptor[];interactions:{path:string}});
export interface EntityRef {type:EntityType;id:string}
export interface Entity {id:string;type:EntityType;title:string;description:string;visibility:Visibility;relationships:EntityRef[]}
export type Inline={kind:"text"|"code";text:string}|{kind:"emphasis"|"strong";children:Inline[]}|{kind:"entity";ref:EntityRef;label:string;line?:number}|{kind:"section";chapterId:string;sectionId:string;label:string;line?:number}|{kind:"image";assetId:string;alt:string;line?:number}|{kind:"link";href:string;label:string}|{kind:"map";ref:MapLink;label:string;line?:number};
export type Block={kind:"paragraph";inlines:Inline[]}|{kind:"list";ordered:boolean;items:Inline[][]}|{kind:"code";text:string;language:string}|{kind:"table";header:Inline[][];rows:Inline[][][]}|{kind:"semantic";semantic:SemanticKind;visibility:Visibility;blocks:Block[]};
export interface Section {id:string;title:string;level:number;visibility:Visibility;blocks:Block[]}
export interface Chapter {id:string;title:string;sections:Section[]}
export interface Adventure {manifest:PackageManifest;chapters:Chapter[];entities:Entity[];assets:AssetDescriptor[];maps?:MapDocument[];interactions?:InteractionDocument}
export interface Diagnostic {code:string;path:string;message:string;line?:number}
export class PackageError extends Error {override name="PackageError";readonly diagnostic:Diagnostic;constructor(diagnostic:Diagnostic){super(diagnostic.path+(diagnostic.line===undefined?"":":"+diagnostic.line)+": "+diagnostic.message);this.diagnostic=diagnostic;}}
export function reject(code:string,path:string,message:string,line?:number):never{throw new PackageError({code,path,message,...(line===undefined?{}:{line})});}
export interface RevisionSummary extends RevisionKey {title:string;summary:string;digest:string;bytes:number}
export interface Position {chapterId:string;sectionId:string}
export interface ReaderState {position:Position|null;bookmarks:Position[]}
export interface SearchHit {kind:"section"|"entity";title:string;excerpt:string;chapterId?:string;sectionId?:string;entity?:EntityRef;score:number}
export interface SearchFilter {kind?:"section"|"entity";entityType?:EntityType}
export interface Backlink {kind:"section"|"entity";title:string;chapterId?:string;sectionId?:string;entity?:EntityRef}
export interface PackageFile {size:number;arrayBuffer():Promise<ArrayBuffer>}
export interface ValidatedPackage {adventure:Adventure;digest:string;bytes:Uint8Array}
export interface NativeStore {
 list():Promise<RevisionSummary[]>;
 importPackage(file:PackageFile):Promise<{status:"imported"|"unchanged";revision:RevisionSummary}>;
 get(key:RevisionKey):Promise<Adventure|undefined>;
 /** Read-only validated map references avoid a second geometry compile after cloning. */
 getMapWorkspace?(key:RevisionKey):Promise<{title:string;digest:string;maps:readonly MapDocument[];boundBridgeMapIds?:readonly string[]}|undefined>;
 exportPackage(key:RevisionKey):Promise<Uint8Array>;
 remove(key:RevisionKey,expectedDigest:string):Promise<void>;
 getAsset(key:RevisionKey,assetId:string):Promise<Blob>;
 search(key:RevisionKey,query:string,filter?:SearchFilter):Promise<SearchHit[]>;
 backlinks(key:RevisionKey,ref:EntityRef):Promise<Backlink[]>;
 getReaderState(key:RevisionKey):Promise<ReaderState>;
 setPosition(key:RevisionKey,position:Position):Promise<ReaderState>;
 toggleBookmark(key:RevisionKey,position:Position):Promise<ReaderState>;
 exportBackup():Promise<Uint8Array>;
 restoreBackup(file:PackageFile):Promise<void>;
 close():void;
}
export function revisionKey(key:RevisionKey):string{return JSON.stringify([key.id,key.revision]);}
export function validId(value:unknown):value is string{return typeof value==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(value)&&!/[\r\n]/.test(value);}
