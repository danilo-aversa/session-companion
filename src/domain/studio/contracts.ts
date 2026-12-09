import type {Adventure,Diagnostic,PackageFile,RevisionKey,ValidatedPackage} from "../adventure/contracts.ts";
export const STUDIO_LIMITS={drafts:16,retainedBytes:64*1024*1024,operations:512,patchBytes:48*1024*1024,metadataBytes:256*1024,backupBytes:72*1024*1024} as const;
export const KIT_VERSION="1.10.0";
export interface DraftBase extends RevisionKey {digest:string}
export interface DraftMetadata {brief:string;plan:string;review:string}
export interface DraftSource {schemaVersion:1;id:string;adventureId:string;base:DraftBase|null;baseSnapshotDigest:string|null;targetRevision:string;version:number;digest:string;updatedAt:string;metadata:DraftMetadata;files:Map<string,Uint8Array>}
export interface DraftSummary {id:string;adventureId:string;base:DraftBase|null;targetRevision:string;version:number;digest:string;updatedAt:string;bytes:number}
export type DraftEdit={kind:"add"|"replace";path:string;bytes:Uint8Array}|{kind:"remove";path:string};
export type PatchPayload={encoding:"utf8"|"base64";data:string};
export type PatchOperation={op:"add";path:string;payload:PatchPayload}|{op:"replace";path:string;expectedSha256:string;payload:PatchPayload}|{op:"remove";path:string;expectedSha256:string};
export interface RevisionPatch {schemaVersion:1;adventureId:string;baseRevision:string;baseDigest:string;expectedDraftDigest?:string;targetRevision:string;operations:PatchOperation[]}
export interface FileImpact {path:string;kind:"added"|"removed"|"changed";before:string|null;after:string|null;beforeBytes:number;afterBytes:number}
export interface IdImpact {scope:string;id:string;kind:"added"|"removed"|"changed"}
export interface PatchReview {draftId:string;version:number;digest:string;targetRevision:string;candidateDigest:string;files:FileImpact[];ids:IdImpact[];referencesChanged:boolean;visibilityChanged:boolean;geometryChanged:boolean;priorAdventure:Adventure;adventure:Adventure;candidateFiles:Map<string,Uint8Array>}
export type DraftValidation={ok:true;draftId:string;version:number;digest:string;package:ValidatedPackage;advisories:Diagnostic[]}|{ok:false;draftId:string;version:number;digest:string;diagnostic:Diagnostic};
export interface DraftStore {
 list():Promise<DraftSummary[]>;get(id:string):Promise<DraftSource|undefined>;
 create(template:"blank"|"mapped"|"interactive",title:string):Promise<DraftSource>;
 fork(file:PackageFile,targetRevision:string):Promise<DraftSource>;
 importSource(file:PackageFile):Promise<DraftSource>;
 save(id:string,expectedVersion:number,edits:readonly DraftEdit[],metadata?:DraftMetadata,targetRevision?:string):Promise<DraftSource>;
 validate(id:string):Promise<DraftValidation>;
 reviewPatch(id:string,file:PackageFile):Promise<PatchReview>;
 applyPatch(id:string,expectedVersion:number,file:PackageFile,review:PatchReview):Promise<DraftSource>;
 approve(id:string,expectedVersion:number,expectedDigest:string):Promise<ValidatedPackage>;
 exportBackup():Promise<Uint8Array>;restoreBackup(file:PackageFile):Promise<void>;
 remove(id:string,expectedVersion:number):Promise<void>;close():void;
}
export type StudioRoute={page:"studio-library"}|{page:"studio-draft";draftId:string};
export interface KitManifest {kitVersion:string;commit:string;schemas:Record<string,number[]>;node:string;files:{path:string;bytes:number;sha256:string}[]}
