import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Workspace, type WorkspaceProps } from "./Workspace";

const base: WorkspaceProps = {
  store: null,
  storageError: null,
  route: { page: "library" },
  onNavigate: () => undefined,
  theme: "light",
  onThemeChange: () => undefined,
};

describe("Workspace semantic rendering (SSR; no storage or browser simulation)", () => {
  it("reports initial loading and disables file import until storage opens", () => {
    const html = renderToStaticMarkup(<Workspace {...base} />);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Opening local library");
    expect(html).toMatch(/<input[^>]+type="file"[^>]+disabled=""/);
    expect(html).not.toContain("Your library is empty.");
  });

  it("shows a real recovery action and does not present failure as an empty library", () => {
    const html = renderToStaticMarkup(<Workspace {...base} storageError="QA storage denied" />);
    expect(html).toContain('aria-busy="false"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("QA storage denied");
    expect(html).toContain("Retry storage connection");
    expect(html).toContain("does not reset or delete your library");
    expect(html).not.toContain("Your library is empty.");
  });

  it("renders a nonblocking preference warning within the selected theme", () => {
    const html = renderToStaticMarkup(<Workspace {...base} route={{page:"settings"}} theme="dark" preferenceWarning="Theme preference storage is unavailable" offlineReady={false} />);
    expect(html).toContain('class="sc-theme" data-theme="dark"');
    expect(html).toContain("Theme preference storage is unavailable");
    expect(html).toContain("Offline readiness not confirmed");
    expect(html).toContain('aria-label="Preference categories"');
    expect(html).toContain("Storage");
    expect(html).not.toContain("Restore backup (JSON)"); // Storage category is verified by actual browser journeys.
    expect(html).toContain("Slate · Dark");
    expect(html).toContain('aria-pressed="true"');
  });

  it("keeps essential local data warning while removing repeated introductory copy", () => {
    const html = renderToStaticMarkup(<Workspace {...base}/>);
    expect(html).toContain("Browser data may be cleared · Keep a backup.");
    expect(html).toContain('aria-label="Export backup"');
    expect(html).not.toContain("sc-eyebrow");
    expect(html).not.toContain("Full Reader, maps");
    expect(html).not.toContain("Local workspace");
  });
  it("shows positive offline status only when supplied by the actual application", () => {
    const unconfirmed = renderToStaticMarkup(<Workspace {...base} route={{page:"settings"}} />);
    expect(unconfirmed).not.toContain("Offline assets ready");
    const ready = renderToStaticMarkup(<Workspace {...base} route={{page:"settings"}} offlineReady={true} />);
    expect(ready).toContain("Offline assets ready");
  });
});
