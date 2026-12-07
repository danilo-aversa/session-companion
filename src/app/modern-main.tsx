import {createRoot} from "react-dom/client";
import {App} from "./App";
const root=document.getElementById("root");
if(!root) throw new Error("Missing root");
// Restore before mounting the Master shell. A fresh explicit QR or owner
// route always wins; only a bare site or consumed join route is auto-resumed.
async function start(){
 const original=location.hash;
 if(!location.search&&(original===""||original==="#/live/join"||/^#\/live\/guest\//.test(original))){
  const {savedPlayerSession}=await import("../data/lan-signaling.ts");
  const sid=await savedPlayerSession();
  if(sid&&location.hash===original&&(original===""||original==="#/live/join"))history.replaceState(null,"",location.pathname+"#/live/guest/"+sid);
 }
 createRoot(root!).render(<App/>);
}
void start().catch(()=>{createRoot(root!).render(<App/>)});
