// Do not statically import React, Master storage or map geometry here.
// Safari 12 has ESM and WebCrypto but no BigInt; the full application graph
// cannot even evaluate on that browser. Keep the existing QR fragment local.
const root=document.getElementById("root");
if(!root)throw Error("Missing root");
const load=typeof BigInt==="function"
 ?import("./modern-main.tsx")
 :import("./reader-compat-bootstrap.ts").then(m=>m.startCompatReader(root));
void load.catch(()=>{root.textContent="Session Companion could not start. Reload the current page or ask the Master for a Reader copy.";});
