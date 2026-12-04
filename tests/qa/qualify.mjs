// Local qualification only. No deployment, dispatch, reset, browser installation or automatic baseline approval.
import {mkdtemp,readFile,writeFile,access,mkdir} from 'node:fs/promises';
import {tmpdir,cpus,totalmem,platform,arch,release} from 'node:os';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sealedEnvironment,sha256,inventory,execute,overall} from './qualification-core.mjs';
const root=fileURLToPath(new URL('../..',import.meta.url));
const expected=process.argv[2];
const shaPattern=/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
if(!expected||!shaPattern.test(expected))throw Error('Usage: node tests/qa/qualify.mjs <exact candidate SHA>');
const out=await mkdtemp(join(tmpdir(),'sc-foundation-qa-'));
const env=sealedEnvironment(process.env,expected);
const npm=process.platform==='win32'?'npm.cmd':'npm';
const node=process.execPath;
const records=[];
const required=['checkout','toolchain','qa-harness','qa-domain','qa-offline-policy','lockfile','npm-ci','lint','typecheck','unit','build','artifact-inventory','audit','qa-ui-contract','qa-dev','qa-production','qa-visual','qa-update','source-unchanged'];
const report={candidate:expected,environment:{node:process.version,platform:platform(),arch:arch(),os:release(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,ramBytes:totalmem()},records,manualGates:['actual Pages publication and commit verification','physical device coverage','human accessibility and visual review','audit findings triage','Direction exact integrated acceptance']};
async function save(){await writeFile(resolve(out,'qualification.json'),JSON.stringify(report,null,2));}
async function mark(id,status,reason){records.push({id,status,reason});console.log(id,status,reason);await save();}
async function run(id,command,args,extra={},timeout=600000){
  const dir=resolve(out,id);await mkdir(dir,{recursive:true});
  const filename=resolve(dir,'output.log');
  const {output,...result}=execute(command,args,{cwd:root,env:{...env,...extra,QA_EVIDENCE_DIR:dir},timeout,shell:process.platform==='win32'&&command===npm});
  await writeFile(filename,output+(result.error?'\n'+result.error:''));
  records.push({id,...result,command,args,log:filename,logSha256:sha256(await readFile(filename))});
  console.log(id,result.status,filename);await save();return result.status==='PASS';
}
const git=(...args)=>execute('git',args,{cwd:root,env,timeout:30000});
function clean(){const head=git('rev-parse','HEAD'),status=git('status','--porcelain','--untracked-files=all');return head.status==='PASS'&&head.output.trim()===expected&&status.status==='PASS'&&!status.output.trim();}
const skip=async(ids,reason)=>{for(const id of ids)await mark(id,'NOT_RUN',reason);};
const pw=['node_modules/@playwright/test/cli.js','test','-c'];
console.log('Evidence:',out);
try{
  const initial=clean();await mark('checkout',initial?'PASS':'FAIL',initial?'Exact clean checkout':'HEAD differs or worktree is dirty');
  if(!initial)throw Error('Refusing to qualify a different or dirty checkout');
  const expectedNode=(await readFile(resolve(root,'.nvmrc'),'utf8')).trim().replace(/^v/,'');
  await mark('toolchain',process.versions.node===expectedNode?'PASS':'FAIL','Node '+process.versions.node+' expected '+expectedNode);
  const strip=Number(process.versions.node.split('.')[0])===22?['--experimental-strip-types']:[];
  await run('qa-harness',node,['--test','tests/qa/qualification-core.node.mjs']);
  await run('qa-domain',node,[...strip,'--test','tests/qa/manifest.node.mjs','tests/qa/schema.node.mjs','tests/qa/boundaries.node.mjs','tests/qa/file-decoding.node.mjs']);
  await run('qa-offline-policy',node,['--test','tests/qa/offline.node.mjs']);
  const tracked=git('ls-files','--error-unmatch','package-lock.json').status==='PASS';
  let lock=false;
  if(tracked){try{report.lockSha256=sha256(await readFile(resolve(root,'package-lock.json')));lock=true;}catch{}}
  await mark('lockfile',lock?'PASS':'FAIL',lock?'Tracked lock SHA256 '+report.lockSha256:'Committed package-lock.json absent');
  const installed=lock&&await run('npm-ci',npm,['ci']);
  if(!installed){
    if(!lock)await mark('npm-ci','NOT_RUN','Missing committed lockfile');
    await skip(['lint','typecheck','unit','build','artifact-inventory','audit','qa-ui-contract','qa-dev','qa-production','qa-visual','qa-update'],'Dependencies unavailable');
  }else{
    await run('lint',npm,['run','lint']);await run('typecheck',npm,['run','typecheck']);await run('unit',npm,['test']);
    const built=await run('build',npm,['run','build']);
    if(built){try{report.buildArtifacts=await inventory(resolve(root,'dist'));await mark('artifact-inventory','PASS',report.buildArtifacts.sha256);}catch(e){await mark('artifact-inventory','FAIL',String(e));}}
    else await mark('artifact-inventory','NOT_RUN','Build failed');
    await run('audit',npm,['audit','--json','--audit-level=high']);
    await run('qa-ui-contract',node,['--test','tests/qa/ui-contract.node.mjs']);
    await run('qa-dev',node,[...pw,'tests/qa/playwright.config.mjs'],{},1800000);
    if(built){
      // Capture and functional verification always run, even without approved references.
      await run('qa-production',node,[...pw,'tests/qa/production.config.mjs'],{QA_VISUAL_MODE:'capture'},3600000);
      let reviewed=false;try{await access(resolve(root,'tests/qa/visual-baselines/review.json'));reviewed=true;}catch{}
      if(reviewed)await run('qa-visual',node,[...pw,'tests/qa/production.config.mjs','--grep','F08/F09'],{QA_VISUAL_MODE:'compare'},1800000);
      else await mark('qa-visual','NOT_RUN','No reviewed baseline manifest; capture evidence retained');
      const a=process.env.QA_UPDATE_A,evidence=process.env.QA_UPDATE_A_EVIDENCE;
      if(a&&evidence){
        try{
          const prior=JSON.parse(await readFile(resolve(evidence),'utf8'));
          const actual=await inventory(resolve(a));
          if(!shaPattern.test(prior.candidate)||prior.candidate===expected||prior.records?.find(x=>x.id==='build')?.status!=='PASS'||prior.buildArtifacts?.sha256!==actual.sha256)throw Error('Prior build evidence/bytes mismatch or same candidate');
          report.priorBuild={candidate:prior.candidate,artifactSha256:actual.sha256};
          await run('qa-update',node,[...pw,'tests/qa/update.config.mjs'],{QA_UPDATE_A:resolve(a),QA_UPDATE_B:resolve(root,'dist'),QA_UPDATE_A_SHA:prior.candidate},1800000);
        }catch(e){await mark('qa-update','FAIL',String(e));}
      }else await mark('qa-update','NOT_RUN','Supply real prior dist and its qualification.json via QA_UPDATE_A / QA_UPDATE_A_EVIDENCE');
    }else await skip(['qa-production','qa-visual','qa-update'],'Build failed');
  }
  const unchanged=clean();await mark('source-unchanged',unchanged?'PASS':'FAIL',unchanged?'Exact HEAD and clean tracked/untracked worktree preserved':'Candidate changed during qualification');
}catch(e){report.fatal=String(e);console.error(report.fatal);}
finally{
  await skip(required.filter(id=>!records.some(r=>r.id===id)),'Prerequisite or unexpected failure prevented execution');
  report.automatedPass=!report.fatal&&overall(records,required);await save();
  console.log(report.automatedPass?'ALL AUTOMATED CHECKS PASS — manual gates remain':'BLOCK / incomplete automated evidence');
  process.exitCode=report.automatedPass?0:1;
}
