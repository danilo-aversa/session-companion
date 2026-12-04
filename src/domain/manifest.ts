export const MANIFEST_BYTES = 1024 * 1024;
export const BACKUP_BYTES = 16 * MANIFEST_BYTES;
export const MAX_ADVENTURES = 1000;
export interface AdventureManifest { schemaVersion: 1; id: string; title: string; summary: string }
export interface Backup { schemaVersion: 1; kind: "session-companion-backup"; adventures: AdventureManifest[] }
export class ImportError extends Error { override name = "ImportError"; }
function fail(message: string): never { throw new ImportError(message); }
function parse(text: string, limit: number): unknown {
  if (text.length > limit || new TextEncoder().encode(text).byteLength > limit) fail("File exceeds size limit");
  try { return JSON.parse(text) as unknown; } catch { return fail("Invalid JSON"); }
}
function record(value: unknown, keys: string[]): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return fail("Expected object");
  const obj = value as Record<string, unknown>;
  if (Object.keys(obj).length !== keys.length || keys.some(k => !Object.hasOwn(obj,k))) fail("Unexpected or missing fields");
  return obj;
}
export function validateManifest(value: unknown): AdventureManifest {
  const o = record(value, ["schemaVersion","id","title","summary"]);
  const {schemaVersion,id,title,summary} = o;
  if (schemaVersion !== 1) return fail("Unsupported manifest version");
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) return fail("Invalid ID");
  if (typeof title !== "string" || !title.trim() || Array.from(title).length > 256) return fail("Invalid title");
  if (typeof summary !== "string" || summary.length > MANIFEST_BYTES) return fail("Invalid summary");
  const item: AdventureManifest = {schemaVersion:1,id,title,summary};
  if (new TextEncoder().encode(JSON.stringify(item)).byteLength > MANIFEST_BYTES) fail("Manifest exceeds size limit");
  return item;
}
export function parseManifest(text: string): AdventureManifest { return validateManifest(parse(text,MANIFEST_BYTES)); }
export function parseBackup(text: string): Backup {
  const o=record(parse(text,BACKUP_BYTES),["schemaVersion","kind","adventures"]);
  if(o.schemaVersion!==1 || o.kind!=="session-companion-backup") return fail("Unsupported backup");
  if(!Array.isArray(o.adventures)||o.adventures.length>MAX_ADVENTURES) return fail("Invalid backup collection");
  const adventures=o.adventures.map(validateManifest);
  if(new Set(adventures.map(a=>a.id)).size!==adventures.length) fail("Duplicate adventure ID in backup");
  return {schemaVersion:1,kind:"session-companion-backup",adventures};
}

/** Strict file boundary: reject malformed UTF-8 rather than silently substitute U+FFFD. */
export async function readJsonFile(file:Pick<File,"size"|"arrayBuffer">,limit:number):Promise<string>{
  if(file.size>limit) fail("File exceeds size limit");
  const bytes=await file.arrayBuffer();
  if(bytes.byteLength>limit) fail("File exceeds size limit");
  try {return new TextDecoder("utf-8",{fatal:true}).decode(bytes);} catch {return fail("Invalid UTF-8 encoding");}
}
