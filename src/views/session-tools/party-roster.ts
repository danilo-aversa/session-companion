import type {CharacterKey,CharacterSession,CharacterStore} from "../../domain/character/contracts";
/** The strict archive API takes only id/revision, never a library summary. Do not
 * create sessions while reading; do not substitute another revision or scope. */
export async function readPartyRoster(store:Pick<CharacterStore,"list"|"listSessions"|"getSession">,sessionId:string){
 const rows=await store.list(),members:{key:CharacterKey;name:string;state:CharacterSession}[]=[];
 for(const row of rows){
  const key={id:row.id,revision:row.revision};
  const scope=(await store.listSessions(key)).find(s=>s.sessionId===sessionId&&s.id===key.id&&s.revision===key.revision);
  if(!scope)continue;
  const state=await store.getSession(scope);
  if(state.digest!==row.digest||state.scope.id!==key.id||state.scope.revision!==key.revision||state.scope.sessionId!==sessionId)throw Error("Character session changed; refresh the roster.");
  members.push({key,name:row.name,state});
 }
 return members;
}
