import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {ConfirmDialog} from "./primitives";
describe("Confirmation recovery",()=>{
 it("a stale authority disables confirmation without trapping cancellation",()=>{
  const html=renderToStaticMarkup(<ConfirmDialog title="Publish?" confirmLabel="Confirm action" confirmDisabled onConfirm={()=>{}} onCancel={()=>{}}>Review state.</ConfirmDialog>);
  const buttons=html.match(/<button[^>]*>[^<]*(?:<[^>]+>[^<]*)*?<\/button>/g)??[];
  expect(buttons.find(s=>s.includes("Cancel"))).not.toContain("disabled");
  expect(buttons.find(s=>s.includes("Confirm action"))).toContain("disabled");
 });
});
