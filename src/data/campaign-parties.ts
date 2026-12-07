import {validId} from "../domain/adventure/contracts";
import {parseStrictJson} from "../domain/adventure/json";
import {LIVE_LIMITS} from "../domain/live/contracts";
import {sameDiskPreimage,type DirectoryRepository,type DiskPreimage} from "./directory-repository";
import type {CharacterKey} from "../domain/character/contracts.ts";

/** Optional play setup only: the authority's saved character and HP remain canonical.
 * Never persist an owner credential, live assignment or derived sheet here. */
export type CampaignCharacterRef={id:string;revision:string;digest:string;sessionId?:string;expectedVersion?:number};
type Source={id:string;revision:string;digest:string};
type Entry={adventure:Source;characters:CampaignCharacterRef[]};
const namespace="campaign-parties",maxEntries=256;
function source(value:unknown):Source{if(!value||typeof value!=="object")throw Error("Invalid campaign reference");const x=value as Record<string,unknown>;if(!validId(x.id)||!validId(x.revision)||typeof x.digest!=="string"||! /^[a-f0-9]{64}$/.test(x.digest))throw Error("Invalid campaign reference");return {id:x.id,revision:x.revision,digest:x.digest}}
const key=(x:Source)=>JSON.stringify([x.id,x.revision,x.digest]);
function character(value:unknown):CampaignCharacterRef{const s=source(value),x=value as Record<string,unknown>;if(x.sessionId!==undefined&&!validId(x.sessionId))throw Error("Invalid saved character session");return {...s,...(typeof x.sessionId==="string"?{sessionId:x.sessionId}:{})}}
function roster(value:unknown){if(!Array.isArray(value)||value.length>LIVE_LIMITS.characters)throw Error("Invalid campaign party");const refs=value.map(character);if(new Set(refs.map(c=>JSON.stringify([c.id,c.revision]))).size!==refs.length||new Set(refs.map(c=>c.sessionId??"")).size>1)throw Error("Invalid campaign party");return refs}
function decode(bytes:Uint8Array|null):Entry[]{if(!bytes)return [];if(bytes.length>1024*1024)throw Error("Campaign setup exceeds limit");const raw=parseStrictJson(bytes,"campaign parties") as {schemaVersion?:unknown;entries?:unknown};if(raw?.schemaVersion!==1||!Array.isArray(raw.entries)||raw.entries.length>maxEntries)throw Error("Invalid campaign setup");const entries=raw.entries.map((v:unknown)=>{if(!v||typeof v!=="object")throw Error("Invalid campaign setup");const x=v as {adventure?:unknown;characters?:unknown};return {adventure:source(x.adventure),characters:roster(x.characters)}});if(new Set(entries.map(e=>key(e.adventure))).size!==entries.length)throw Error("Duplicate campaign setup");return entries}
export async function loadCampaignParty(repo:DirectoryRepository,adventure:Source){const disk=await repo.read(namespace);if(disk.recovered)throw Error("Recover the campaign setup in Preferences");return {characters:decode(disk.bytes).find(e=>key(e.adventure)===key(source(adventure)))?.characters??[],preimage:{generation:disk.generation,token:disk.token,recovered:disk.recovered}}}
export async function readCampaignParty(repo:DirectoryRepository,adventure:Source){return (await loadCampaignParty(repo,adventure)).characters}
export async function saveCampaignParty(repo:DirectoryRepository,adventure:Source,characters:readonly CampaignCharacterRef[],expected:DiskPreimage){const disk=await repo.read(namespace);if(disk.recovered)throw Error("Recover the campaign setup in Preferences");if(!sameDiskPreimage(expected,disk))throw Error("Party setup changed. Reopen the party and review before saving.");const exact=source(adventure),refs=roster(characters),entries=decode(disk.bytes).filter(e=>key(e.adventure)!==key(exact));if(refs.length)entries.push({adventure:exact,characters:refs});if(entries.length>maxEntries)throw Error("Campaign setup limit reached");return repo.commit(namespace,disk,new TextEncoder().encode(JSON.stringify({schemaVersion:1,entries})))}

/** Plan only; caller holds the exclusive Master lock and commits before archive deletion. */
export async function prepareForcedPartyRemoval(repo:DirectoryRepository,characterKey:CharacterKey){
 const disk=await repo.read(namespace);if(disk.recovered)throw Error("Recover the campaign setup in Preferences");
 const entries=decode(disk.bytes);let count=0;
 const next=entries.map(entry=>{const characters=entry.characters.filter(c=>c.id!==characterKey.id||c.revision!==characterKey.revision);if(characters.length!==entry.characters.length)count++;return {...entry,characters};}).filter(e=>e.characters.length>0);
 return {key:namespace,expected:disk,bytes:count?new TextEncoder().encode(JSON.stringify({schemaVersion:1,entries:next})):null,count};
}
