export type Route = {page:"library"} | {page:"detail";id:string} | {page:"settings"};
export function readRoute(hash: string): Route {
  if(hash==="#/settings") return {page:"settings"};
  const match=/^#\/library\/([A-Za-z0-9_-]{1,128})$/.exec(hash);
  return match?.[1] ? {page:"detail",id:match[1]} : {page:"library"};
}
export function navigate(route: Route): void {
  location.hash=route.page==="detail" ? "#/library/"+encodeURIComponent(route.id) : "#/"+route.page;
}
