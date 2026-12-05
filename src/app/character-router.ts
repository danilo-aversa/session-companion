import {validId} from "../domain/adventure/contracts";
export type CharacterRoute={page:"character-library"}|{page:"character-sheet";id:string;revision:string;sessionId?:string};
export function readCharacterRoute(hash:string):CharacterRoute|null{const p=hash.split("/");if(p[0]!=="#"||p[1]!=="characters")return null;if(p.length===2)return {page:"character-library"};const [, ,id,revision,sessionId]=p;if(!validId(id)||!validId(revision))return {page:"character-library"};if(p.length===4)return {page:"character-sheet",id,revision};if(p.length===5&&validId(sessionId))return {page:"character-sheet",id,revision,sessionId};return {page:"character-library"};}
export function characterHash(route:CharacterRoute):string{return route.page==="character-library"?"#/characters":"#/characters/"+route.id+"/"+route.revision+(route.sessionId?"/"+route.sessionId:"");}
export function navigateCharacter(route:CharacterRoute){location.hash=characterHash(route);}
