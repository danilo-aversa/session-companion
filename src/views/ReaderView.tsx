import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ContextRef } from "../domain/session-tools/contracts";
import type { Adventure, EntityRef, Position, ReaderState } from "../domain/adventure/contracts";
import type { NativeRoute } from "../app/native-router";
import { Button, Disclosure, EmptyState, IconButton, ReadingToolbar, ReferencePanel, Status } from "../ui";
import { BlockContent, type RenderContext, type ReaderQueryStore } from "../ui/adventure-content";
import { orderedPositions, readerRoute, referenceRoute, resolvePosition, samePosition, sectionAt } from "./adventure-presentation";
import { ReferenceBrowser } from "./ReferenceBrowser";

type Panel = { mode: "entities" | "search" | "entity"; entity?: EntityRef };
export interface ReaderProps {
  store: ReaderQueryStore;
  remote?:boolean;
  adventure: Adventure;
  readerState: ReaderState;
  route: Extract<NativeRoute, { page: "reader" }>;
  onNavigate: (route: NativeRoute) => void;
  onPosition: (position: Position) => void;
  onBookmark: (position: Position) => void;
  saving: boolean;
  sessionTools?: (context:ContextRef)=>ReactNode;
}

export function ReaderView({ store, adventure, readerState, route, onNavigate, onPosition, onBookmark, saving, remote=false,sessionTools }: ReaderProps) {
  const [tocOpen, setTocOpen] = useState(() => typeof window === "undefined" || window.matchMedia("(min-width: 901px)").matches);
  const [panel, setPanel] = useState<Panel | null>(null);
  const focusReturn = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const lastPositionRequest = useRef<string | null>(null);
  const revision = { id: adventure.manifest.id, revision: adventure.manifest.revision };
  const position = resolvePosition(adventure, readerState, route);
  const positions = orderedPositions(adventure);
  const current = position ? sectionAt(adventure, position) : undefined;
  const index = positions.findIndex(p => samePosition(p, position));
  const previous = index > 0 ? positions[index - 1] : undefined;
  const next = index >= 0 ? positions[index + 1] : undefined;
  const bookmarked = readerState.bookmarks.some(bookmark => samePosition(bookmark, position));
  const chapterId = position?.chapterId;
  const sectionId = position?.sectionId;

  // Persist the selected stable target, never a transient scroll coordinate.
  // Request once per navigation, including an explicit deep link or restored position.
  useEffect(() => {
    if (!chapterId || !sectionId) { lastPositionRequest.current = null; return; }
    const target = { chapterId, sectionId };
    const request = JSON.stringify([chapterId, sectionId]);
    if (lastPositionRequest.current !== request) {
      const wasNavigating = lastPositionRequest.current !== null;
      lastPositionRequest.current = request;
      // The persisted response can lag behind a more recent user action (A→B→A).
      // Every subsequent explicit navigation must be queued, even if the old
      // confirmed state already equals the new target.
      if (wasNavigating || !samePosition(readerState.position, target)) onPosition(target);
      heading.current?.focus();
    }
  }, [chapterId, sectionId, readerState.position, onPosition]);

  function go(target: Position) {
    setPanel(null);
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 900px)").matches) setTocOpen(false);
    onNavigate(readerRoute(revision, target));
  }
  function openPanel(value: Panel) {
    if (!panel && document.activeElement instanceof HTMLElement) focusReturn.current = document.activeElement;
    setPanel(value);
  }
  function closePanel() {
    setPanel(null);
    // Focus the original control if it is still mounted, otherwise the section heading.
    const element = focusReturn.current;
    window.requestAnimationFrame(() => { if (element?.isConnected) element.focus(); else heading.current?.focus(); });
    focusReturn.current = null;
  }

  if (!position || !current) return <div className="sc-a-shell">
    <div className="sc-a-heading"><h1>{adventure.manifest.title}</h1></div>
    <EmptyState title="Section not found"><Button onClick={() => onNavigate(readerRoute(revision))}>Resume reader</Button></EmptyState>
  </div>;

  const context: RenderContext = {
    store, revision,
    onEntity: ref => openPanel({ mode: "entity", entity: ref }),
    onSection: go,
    ...(remote?{remote:true}:{onMap: (ref: import("../domain/map/contracts").MapLink) => onNavigate({page:"map",...revision,...ref})})
  };
  return <div className="sc-a-shell">
    <div className="sc-a-heading">
      <div className="sc-a-title"><h1>{adventure.manifest.title}</h1><p className="sc-meta">{revision.id} / {revision.revision}</p></div>
      <div className="sc-a-toolbar">{!remote && !!adventure.maps?.length && <IconButton label="Open map" icon="map" onClick={()=>{const map=adventure.maps?.[0];if(map)onNavigate({page:"map",...revision,mapId:map.id});}}/>}
      <ReadingToolbar bookmarked={bookmarked} bookmarkPending={saving} onBookmark={() => onBookmark(position)}
        onPrevious={previous ? () => go(previous) : undefined} onNext={next ? () => go(next) : undefined}
        onReference={() => openPanel({ mode: "entities" })} onSearch={() => openPanel({ mode: "search" })}/></div>
    </div>
    <div className={`sc-a-reader-grid${panel ? " sc-a-with-reference" : ""}`}>
      <aside className="sc-a-toc" aria-label="Table of contents">
        <Disclosure label="Contents" open={tocOpen} onToggle={() => setTocOpen(value => !value)}>
          <nav aria-label="Chapters and sections" className="sc-a-toc-nav">
            {adventure.chapters.map(chapter => <section key={chapter.id} className="sc-a-toc-chapter">
              <h3>{chapter.title}</h3>
              <ul className="sc-a-toc-list">
                {chapter.sections.map(section => {
                  const target = { chapterId: chapter.id, sectionId: section.id };
                  const active = samePosition(target, position);
                  return <li key={section.id}><Button className="sc-a-toc-section"
                    aria-current={active ? "location" : undefined} onClick={() => go(target)}>
                    <span className="sc-a-toc-text">{section.title}</span>
                    {readerState.bookmarks.some(b => samePosition(b, target)) && <span className="sc-a-bookmarked" aria-label="Bookmarked">◆</span>}
                  </Button></li>;
                })}
              </ul>
            </section>)}
          </nav>
        </Disclosure>
        {readerState.bookmarks.length > 0 && <section className="sc-a-bookmarks" aria-label="Bookmarks">
          <h3>Bookmarks</h3>
          <ul className="sc-a-toc-list">
            {readerState.bookmarks.map(bookmark => {
              const target = sectionAt(adventure, bookmark);
              return target ? <li key={bookmark.chapterId + ":" + bookmark.sectionId}>
                <Button className="sc-a-target" onClick={() => go(bookmark)}><span className="sc-a-target-copy">
                  <strong>{target.section.title}</strong><span className="sc-meta">{target.chapter.title}</span>
                </span></Button></li> : null;
            })}
          </ul>
        </section>}
      </aside>
      <article className="sc-a-document" aria-label="Adventure reader">
        <header className="sc-a-document-header">
          <p className="sc-meta">{current.chapter.title} · {index + 1}/{positions.length}</p>
          <div className="sc-a-panel-heading"><h2 ref={heading} tabIndex={-1}>{current.section.title}</h2>
            {current.section.visibility !== "public" && <span className="sc-a-private">DM only</span>}</div>
        </header>
        <section className="sc-a-reading-section" aria-label={current.section.title}>
          <div className="sc-a-prose"><BlockContent blocks={current.section.blocks} context={context} visibility={current.section.visibility}/></div>
        </section>
        {sessionTools?.({kind:"section",position})}
        <div className="sc-a-reader-pagination">
          {previous && <Button icon="back" aria-label="Go to previous section" onClick={() => go(previous)}>Previous</Button>}
          <span className="sc-meta">{index + 1} / {positions.length}</span>
          {next && <Button icon="next" aria-label="Go to next section" onClick={() => go(next)}>Next</Button>}
        </div>
      </article>
      {panel && <ReferencePanel title={panel.mode === "search" ? "Search" : "Reference"} onClose={closePanel}>
        <ReferenceBrowser key={panel.mode === "search" ? "search" : "reference"} store={store} adventure={adventure}
          compact initialSearch={panel.mode === "search"} selected={panel.entity}
          onEntity={entity => setPanel(currentPanel => ({ mode: currentPanel?.mode ?? "entity", entity }))}
          onSection={go}/>
        {panel.entity&&sessionTools?.({kind:"entity",ref:panel.entity})}
        {!remote&&<Button onClick={() => onNavigate(referenceRoute(revision, panel.entity))}>Open reference view</Button>}
      </ReferencePanel>}
    </div>
    {saving && <Status>Saving reading state…</Status>}
  </div>;
}
