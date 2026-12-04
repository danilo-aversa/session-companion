// Independent synthetic Foundation v1 inputs. No production imports.
export const LIMIT = 1024 * 1024;
export const BACKUP_LIMIT = 16 * LIMIT;
export const original = Object.freeze({schemaVersion:1,id:"qa-original",title:"QA Original",summary:"Preserve this record."});
export const second = Object.freeze({schemaVersion:1,id:"qa-second",title:"QA Second",summary:"Independent synthetic record."});
export const backup = adventures => JSON.stringify({schemaVersion:1,kind:"session-companion-backup",adventures});
export const literal = "<img src=x onerror=alert(1)><script>alert(1)</script>";
export const hostile = {...second,id:"qa-literal",title:literal,summary:literal};
export const longTitle = {...second,id:"qa-long",title:"W".repeat(256)};
export function sizedManifest(bytes, character="x") {
  const base = {...second,id:"qa-boundary",summary:""};
  const overhead = Buffer.byteLength(JSON.stringify(base));
  const size = bytes-overhead;
  if (!Number.isSafeInteger(size) || size<0) throw new RangeError("Invalid byte target");
  const width = Buffer.byteLength(character);
  const text = JSON.stringify({...base,summary:character.repeat(Math.floor(size/width))+"x".repeat(size%width)});
  if (Buffer.byteLength(text)!==bytes) throw new Error("Fixture length mismatch");
  return text;
}
export const invalidManifests = [
  ["syntax", "{\"schemaVersion\":"],
  ["null", "null"],
  ["array", "[]"],
  ["missing", JSON.stringify({schemaVersion:1,id:"qa-missing",title:"Missing"})],
  ["wrong type", JSON.stringify({...second,summary:42})],
  ["version", JSON.stringify({...second,schemaVersion:2})],
  ["extra field", JSON.stringify({...second,script:"alert(1)"})],
  ["prototype field", JSON.stringify(second).replace(/}$/, ', "__proto__":{"polluted":true}}')],
  ["bad ID", JSON.stringify({...second,id:"../bad"})],
  ["empty title", JSON.stringify({...second,title:"  "})],
  ["long title", JSON.stringify({...second,title:"x".repeat(257)})],
  ["oversize ASCII", sizedManifest(LIMIT+1)],
  ["oversize Unicode", sizedManifest(LIMIT+1,"é")],
];
export const invalidBackups = [
  ["syntax", "{"],
  ["version", JSON.stringify({schemaVersion:2,kind:"session-companion-backup",adventures:[second]})],
  ["wrong kind", JSON.stringify({schemaVersion:1,kind:"other",adventures:[second]})],
  ["duplicate", backup([second,second])],
  ["late invalid entry", backup([second,{...original,schemaVersion:2}])],
  ["over count", backup(Array.from({length:1001},(_,i)=>({...second,id:"qa-"+i})))],
  ["oversize", " ".repeat(BACKUP_LIMIT+1)],
];
