import type {CharacterKey,CharacterSession,CharacterStore} from "../../domain/character/contracts";
/** The strict archive API takes only id/revision, never a library summary. Do not
 * create sessions while reading; do not substitute another revision or scope. */
export async function readPartyRoster(store:Pick<CharacterStore,"list"|"listSessions"|"getSession"|"readParty">,sessionId:string){
 const members:{key:CharacterKey;name:string;state:CharacterSession}[]=[];
 const add=(row:{id:string;revision:string;digest:string;name:string},state:CharacterSession)=>{
  const key={id:row.id,revision:row.revision};
  if(state.digest!==row.digest||state.scope.id!==key.id||state.scope.revision!==key.revision||state.scope.sessionId!==sessionId)throw Error("Character session changed; refresh the roster.");
  members.push({key,name:row.name,state});
 };
 if(store.readParty){for(const {summary,state} of await store.readParty(sessionId))add(summary,state);return members;}
 const rows=await store.list();
 for(const row of rows){
  const key={id:row.id,revision:row.revision};
  const scope=(await store.listSessions(key)).find(s=>s.sessionId===sessionId&&s.id===key.id&&s.revision===key.revision);
  if(!scope)continue;
  const state=await store.getSession(scope);
  add(row,state);
 }
 return members;
}
