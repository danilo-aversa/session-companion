import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChoiceField, Disclosure, ReferenceLink, RouteLink, SearchField, SemanticBlock, ScrollTable } from "./reader-primitives";
const noop=()=>undefined;
describe("Iteration A shared presentation primitives",()=>{
  it("uses named native search and selection controls",()=>{
    const s=renderToStaticMarkup(<SearchField value="gate" onChange={noop}/>);
    expect(s).toContain('type="search"');expect(s).toContain("Search adventure");expect(s).toContain('value="gate"');
    const f=renderToStaticMarkup(<ChoiceField label="Entity type" value="npc" options={[{value:"npc",label:"NPC"}]} onChange={noop}/>);
    expect(f).toContain("<select");expect(f).toContain("Entity type");expect(f).toContain('selected=""');
  });
  it("renders explicit DM-only labels and escapes all authored text",()=>{
    const html=renderToStaticMarkup(<SemanticBlock kind="secret" privateContent title="<script>">{"<img src=x>"}</SemanticBlock>);
    expect(html).toContain("DM only");expect(html).toContain("Secret");expect(html).toContain("&lt;script&gt;");expect(html).not.toContain("<img");
  });
  it("does not interpret an arbitrary imported href",()=>{
    for (const href of ["javascript:alert(1)", "#/bad path", "#/bad\npath", "#/bad\u0000path"]) {
      expect(renderToStaticMarkup(<RouteLink href={href}>Unsafe</RouteLink>)).not.toContain("<a");
    }
    expect(renderToStaticMarkup(<RouteLink href="#/reader/a/r/c">Chapter</RouteLink>)).toContain('href="#/reader/a/r/c"');
    expect(renderToStaticMarkup(<ReferenceLink onOpen={noop}>NPC</ReferenceLink>)).toContain('type="button"');
  });
  it("keeps disclosure and table semantics keyboard available",()=>{
    expect(renderToStaticMarkup(<Disclosure label="Contents" open={false} onToggle={noop}>Contents</Disclosure>)).toContain('aria-expanded="false"');
    expect(renderToStaticMarkup(<ScrollTable label="Checks"><table><tbody><tr><td>12</td></tr></tbody></table></ScrollTable>)).toContain('tabindex="0"');
  });
});
