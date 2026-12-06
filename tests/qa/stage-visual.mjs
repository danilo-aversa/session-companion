// Read only actual extracted CI artifact. The archive digest is verified before
// extraction by the caller; supply the digest reported by Actions and checked
// against the downloaded ZIP. This script never approves a visual baseline.
import {resolve} from "node:path";
import {collectCaptures,stageCaptures} from "./visual-provenance.mjs";
const [root,output,candidateSha,run,artifact,archiveSha256]=process.argv.slice(2);
if(!root||!output||!candidateSha||!run||!artifact||!archiveSha256)throw Error("Usage: node tests/qa/stage-visual.mjs <extracted artifact> <new output dir> <candidate SHA> <run ID> <artifact ID> <archive SHA256>");
const capture=await collectCaptures(resolve(root),{candidateSha,runId:Number(run),artifactId:Number(artifact),archiveSha256});
await stageCaptures(capture,resolve(output));
console.log(JSON.stringify({candidateSha,runId:Number(run),artifactId:Number(artifact),count:Object.keys(capture.inventory.references).length,output:resolve(output),review:"NOT_APPROVED"}));
