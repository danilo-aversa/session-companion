import type {StudioRoute} from "../domain/studio/contracts.ts";
export function readStudioRoute(hash:string):StudioRoute|null{
 if(hash==="#/studio")return {page:"studio-library"};
 const m=/^#\/studio\/([a-f0-9-]{36})$/.exec(hash);
 return m?{page:"studio-draft",draftId:m[1]!}:null;
}
export function navigateStudio(route:StudioRoute):void{location.hash=route.page==="studio-library"?"#/studio":"#/studio/"+route.draftId;}
