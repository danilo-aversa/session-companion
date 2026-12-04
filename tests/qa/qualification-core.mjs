import {createHash} from 'node:crypto';
import {readFile,readdir,lstat} from 'node:fs/promises';
import {join,relative,sep} from 'node:path';
import {spawnSync} from 'node:child_process';

// Standalone suites support supplemental source/URL overrides. The qualification
// driver must never inherit them: otherwise its claimed SHA is not its input.
export function sealedEnvironment(source, candidate) {
  const env = Object.fromEntries(Object.entries(source).filter(([key]) => {
    const k=key.toUpperCase();
    return !k.startsWith('QA_') && !['NODE_OPTIONS','NODE_PATH','PLAYWRIGHT_HTML_OUTPUT_DIR','PLAYWRIGHT_HTML_OPEN','PLAYWRIGHT_JUNIT_OUTPUT_FILE','PLAYWRIGHT_JSON_OUTPUT_FILE'].includes(k);
  }));
  return {...env,QA_CANDIDATE_SHA:candidate};
}
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export async function inventory(root) {
  const files=[];
  async function walk(dir) {
    for (const name of (await readdir(dir)).sort()) {
      const path=join(dir,name), stat=await lstat(path);
      if(stat.isSymbolicLink())throw Error('Unexpected symlink in artifact: '+relative(root,path));
      if(stat.isDirectory())await walk(path);
      else if(stat.isFile()){
        const bytes=await readFile(path);
        files.push({path:relative(root,path).split(sep).join('/'),bytes:bytes.length,sha256:sha256(bytes)});
      } else throw Error('Unsupported artifact entry: '+relative(root,path));
    }
  }
  await walk(root);
  files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  if(!files.length)throw Error('Empty artifact inventory');
  return {files,sha256:sha256(JSON.stringify(files))};
}
export function execute(command,args,options={}) {
  const {timeout=600000,...rest}=options;
  const started=Date.now();
  const result=spawnSync(command,args,{encoding:'utf8',maxBuffer:64*1024*1024,timeout,...rest});
  return {status:result.status===0&&!result.error?'PASS':'FAIL',exitCode:result.status,signal:result.signal??null,error:result.error?String(result.error):null,durationMs:Date.now()-started,output:(result.stdout??'')+(result.stderr??'')};
}
export function overall(records,required) {
  const ids=new Map();
  for(const record of records){if(ids.has(record.id))return false;ids.set(record.id,record.status);}
  return required.every(id=>ids.get(id)==='PASS')&&records.every(r=>r.status==='PASS');
}
