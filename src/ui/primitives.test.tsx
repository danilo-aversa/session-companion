import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Brand, Button, ConfirmDialog, DraftingField, EmptyState, FileInput, IconButton, Nav, Sigil, Status } from "./index";

const noop = () => undefined;

describe("shared primitive semantic rendering (SSR; not browser interaction)", () => {
  it("uses a native non-submitting button and preserves disabled/pressed attributes", () => {
    const html = renderToStaticMarkup(<Button variant="primary" disabled aria-pressed={true}>Save</Button>);
    expect(html).toContain("<button");
    expect(html).toContain('type="button"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("sc-button--primary");
  });

  it("keeps decorative art and operational glyphs hidden from assistive technology", () => {
    const html = renderToStaticMarkup(<Button icon="download">Export backup</Button>);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('focusable="false"');
    expect(html).toContain("Export backup");
    expect(html).not.toContain('role="img"');
    const brand = renderToStaticMarkup(<Brand title="Session Companion" subtitle="Local workspace"/>);
    expect(brand).toContain('aria-hidden="true"');
    expect(brand).toContain("Session Companion");
    const seal = renderToStaticMarkup(<Sigil/>);
    expect(seal).not.toContain("<title");
    expect(seal).not.toContain("tabindex");
  });

  it("uses exact accessible names and titles for icon-only native controls", () => {
    const html = renderToStaticMarkup(<IconButton label="Delete adventure" icon="trash" disabled/>);
    expect(html).toContain('aria-label="Delete adventure"');
    expect(html).toContain('title="Delete adventure"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('sc-icon-button');
    expect(html).not.toContain('>Delete adventure<');
    const nav = renderToStaticMarkup(<Nav items={[{id:"settings",label:"Preferences",icon:"settings",iconOnly:true}]} current="settings" onNavigate={noop}/>);
    expect(nav).toContain('aria-current="page"');
    expect(nav).toContain('aria-label="Preferences"');
  });
  it("keeps drafting geometry decorative and non-interactive", () => {
    const html = renderToStaticMarkup(<DraftingField/>);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('focusable="false"');
    expect(html).not.toContain('tabindex');
  });
  it("uses a labeled native file input with an associated description", () => {
    const html = renderToStaticMarkup(<FileInput label="Choose JSON" description="Maximum 1 MiB" onFile={noop} />);
    expect(html).toContain("<label");
    expect(html).toContain('type="file"');
    expect(html).toContain("Choose JSON");
    expect(html).toContain("Maximum 1 MiB");
    const id = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`id="${id}"`);
  });

  it("indicates exactly one current navigation item", () => {
    const html = renderToStaticMarkup(<Nav items={[{id:"library",label:"Library"},{id:"settings",label:"Preferences"}]} current="settings" onNavigate={noop} />);
    expect(html).toContain('<nav class="sc-nav" aria-label="Main navigation">');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain("Preferences");
  });

  it("uses semantic alert/status and escapes imported text", () => {
    const html = renderToStaticMarkup(<Status tone="error">{"<img src=x onerror=alert(1)>"}</Status>);
    expect(html).toContain('role="alert"');
    expect(html).toContain("&lt;img");
    expect(html).not.toContain("<img");
    expect(renderToStaticMarkup(<Status tone="success">Saved</Status>)).toContain('role="status"');
    expect(renderToStaticMarkup(<EmptyState title="Empty"><p>No adventures</p></EmptyState>)).toContain("<h2>Empty</h2>");
  });

  it("associates the native dialog with its visible title and explanation", () => {
    const html = renderToStaticMarkup(<ConfirmDialog title="Delete adventure?" confirmLabel="Delete adventure" onConfirm={noop} onCancel={noop}><p>Deletion is permanent.</p></ConfirmDialog>);
    expect(html).toContain("<dialog");
    for (const attr of ["aria-labelledby", "aria-describedby"]) {
      const id = new RegExp(attr + '="([^"]+)"').exec(html)?.[1];
      expect(id).toBeTruthy();
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain("Delete adventure?");
    expect(html).toContain("Deletion is permanent.");
    expect(html).toContain("Cancel");
  });
});
