import { useCallback, useEffect, useRef, useState } from "react";
import { revisionKey, type Adventure, type NativeStore, type Position, type ReaderState } from "../domain/adventure/contracts";
import type { NativeRoute, MapRoute } from "../app/native-router";
import { Brand, Button, DraftingField, EmptyState, IconButton, Nav, Status, type Theme } from "../ui";
import { errorText } from "../ui/presentation";
import { NativeLibrary } from "./NativeLibrary";
import { ReaderView } from "./ReaderView";
import { NativeToolsLauncher } from "./session-tools/SessionTools";
import { ReferenceBrowser } from "./ReferenceBrowser";
import { readerRoute, referenceRoute } from "./adventure-presentation";
import { pendingWrites, writeState } from "./reader-state";
import "../ui/styles.css";
import "../ui/reader.css";

export interface AdventureWorkspaceProps {
  store: NativeStore | null;
  storageError: string | null;
  route: Exclude<NativeRoute,MapRoute>;
  onNavigate: (route: NativeRoute) => void;
  onBack: () => void;
  theme: Theme;
  offlineReady: boolean;
}


function RevisionWorkspace({ store, route, onNavigate, onActivity }: {
  store: NativeStore; route: Extract<NativeRoute, { page: "reader" | "reference" }>; onNavigate: (route: NativeRoute) => void; onActivity: (busy: boolean, mutating: boolean) => void;
}) {
  const { id, revision } = route;
  const [adventure, setAdventure] = useState<Adventure | undefined>();
  const [readerState, setReaderState] = useState<ReaderState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stateError, setStateError] = useState<string | null>(null);
  const [saving, setSaving] = useState(0);
  const [pendingPosition, setPendingPosition] = useState<{ token: number; position: Position } | null>(null);
  const positionToken = useRef(0);
  const [retry, setRetry] = useState(0);
  const lifecycle = useRef(0);
  const failedPosition = useRef<Position | null>(null);
  const referenceHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const generation = ++lifecycle.current;
    setLoading(true); setLoadError(null); setAdventure(undefined); setReaderState(null); setStateError(null); setSaving(0); setPendingPosition(null);
    failedPosition.current = null; positionToken.current++;
    const key = { id, revision };
    void (async () => {
      try {
        await pendingWrites(store, key);
        const loaded = await store.get(key);
        const state = loaded ? await store.getReaderState(key) : null;
        if (lifecycle.current === generation) { setAdventure(loaded); setReaderState(state); }
      } catch (error) {
        if (lifecycle.current === generation) setLoadError(errorText(error));
      } finally {
        if (lifecycle.current === generation) setLoading(false);
      }
    })();
    return () => { lifecycle.current++; };
  }, [store, id, revision, retry]);

  const persist = useCallback((kind: "position" | "bookmark", position: Position) => {
    const generation = lifecycle.current;
    const key = { id, revision };
    setSaving(count => count + 1);
    setStateError(null);
    const snapshot = { ...position };
    const token = kind === "position" ? ++positionToken.current : 0;
    if (kind === "position") {
      failedPosition.current = null;
      setPendingPosition({ token, position: snapshot });
    }
    void writeState(store, key, () => kind === "position" ? store.setPosition(key, snapshot) : store.toggleBookmark(key, snapshot))
      .then(result => {
        if (lifecycle.current !== generation) return;
        setReaderState(result);
        if (kind === "position" && token === positionToken.current) {
          failedPosition.current = null;
          setPendingPosition(null);
        }
      })
      .catch(error => {
        if (lifecycle.current !== generation) return;
        // A superseded position failure must not replace the retry target for a newer navigation.
        if (kind === "position") {
          if (token !== positionToken.current) return;
          failedPosition.current = snapshot;
          setPendingPosition(null);
        }
        setStateError("Reading state could not be saved: " + errorText(error));
      }).finally(() => { if (lifecycle.current === generation) setSaving(count => Math.max(0, count - 1)); });
  }, [store, id, revision]);
  const onPosition = useCallback((position: Position) => persist("position", position), [persist]);
  const onBookmark = useCallback((position: Position) => persist("bookmark", position), [persist]);

  useEffect(() => { onActivity(loading || saving > 0, false); }, [loading, saving, onActivity]);
  const selectedReference = route.page === "reference" ? route.entityId : undefined;
  useEffect(() => { if (route.page === "reference" && !selectedReference) referenceHeading.current?.focus(); }, [route.page, loading, selectedReference]);
  if (loading) return <Status>Opening adventure…</Status>;
  if (loadError) return <Status tone="error"><p>{loadError}</p><Button onClick={() => setRetry(value => value + 1)}>Retry adventure load</Button></Status>;
  if (!adventure || !readerState) return <EmptyState title="Adventure revision not found"><Button onClick={() => onNavigate({ page: "native-library" })}>Back to adventures</Button></EmptyState>;

  const key = { id, revision };
  const visibleState = pendingPosition ? { ...readerState, position: pendingPosition.position } : readerState;
  return <>
    {stateError && <Status tone="error">
      <p>{stateError}</p>
      {failedPosition.current && <Button disabled={saving > 0} onClick={() => { const position = failedPosition.current; if (position) onPosition(position); }}>Retry saving position</Button>}
    </Status>}
    {route.page === "reader" ? <ReaderView store={store} adventure={adventure} readerState={visibleState} route={route} onNavigate={onNavigate}
      onPosition={onPosition} onBookmark={onBookmark} saving={saving > 0} sessionTools={context=><NativeToolsLauncher adventure={adventure} nativeStore={store} locationContext={context}/>}/>
      : <div className="sc-a-shell">
        <div className="sc-a-heading"><div className="sc-a-title"><h1 ref={referenceHeading} tabIndex={-1}>Reference</h1>
          <p className="sc-meta">{adventure.manifest.title} · {revision}</p></div>
          <div className="sc-a-toolbar">{!!adventure.maps?.length && <IconButton label="Open map" icon="map" onClick={()=>{const map=adventure.maps?.[0];if(map)onNavigate({page:"map",...key,mapId:map.id});}}/>}<Button icon="book" onClick={() => onNavigate(readerRoute(key))}>Resume reader</Button></div>
        </div>
        <ReferenceBrowser store={store} adventure={adventure}
          selected={route.entityType && route.entityId ? { type: route.entityType, id: route.entityId } : undefined}
          onEntity={entity => onNavigate(referenceRoute(key, entity))}
          onSection={position => onNavigate(readerRoute(key, position))}/>
        <NativeToolsLauncher adventure={adventure} nativeStore={store} locationContext={route.entityType&&route.entityId?{kind:"entity",ref:{type:route.entityType,id:route.entityId}}:undefined}/>
      </div>}
  </>;
}

export function AdventureWorkspace({ store, storageError, route, onNavigate, onBack, theme, offlineReady }: AdventureWorkspaceProps) {
  const selected = route.page !== "native-library";
  const viewKey = route.page === "native-library" ? "library" : revisionKey(route);
  const [activity, setActivity] = useState<{ key: string; busy: boolean; mutating: boolean } | null>(null);
  const reportActivity = useCallback((busy: boolean, mutating: boolean) => setActivity({ key: viewKey, busy, mutating }), [viewKey]);
  const childBusy = activity?.key === viewKey ? activity.busy : true;
  const mutating = activity?.key === viewKey && activity.mutating;
  const navItems = selected
    ? [{ id: "native-library", label: "Adventures", icon: "library" }, { id: "reader", label: "Reader", icon: "book" }, { id: "reference", label: "Reference", icon: "reference" }, { id: "studio", label: "Studio", icon: "edit" }, { id: "characters", label: "Characters", icon: "person" }, { id: "live", label: "Live session", icon: "project" }] as const
    : [{ id: "native-library", label: "Adventures", icon: "library" }, { id: "studio", label: "Studio", icon: "edit" }, { id: "characters", label: "Characters", icon: "person" }, { id: "live", label: "Live session", icon: "project" }] as const;
  function navigate(id: string) {
    if (id === "studio") location.hash="#/studio";
    else if (id === "live") location.hash="#/live";
    else if (id === "characters") location.hash="#/characters";
    else if (id === "native-library") onNavigate({ page: "native-library" });
    else if (route.page !== "native-library") {
      const key = { id: route.id, revision: route.revision };
      if (id === "reader") onNavigate(readerRoute(key));
      else if (id === "reference") onNavigate(referenceRoute(key));
    }
  }
  return <div className="sc-theme sc-native-workspace" data-theme={theme}>
    <DraftingField/>
    <header className="sc-header"><div className="sc-header-inner">
      <Brand title="Session Companion"/>
      <div className="sc-a-header-actions">
        <Nav items={navItems} current={route.page} onNavigate={navigate} disabled={mutating}/>
        <IconButton label="Preferences" icon="settings" disabled={mutating} onClick={()=>{location.hash="#/settings";}}/><Button icon="back" onClick={onBack} disabled={mutating}>Legacy library</Button>
      </div>
    </div></header>
    <main className="sc-main sc-a-main" aria-busy={!storageError && (!store || childBusy)}>
      {storageError ? <Status tone="error"><p>{storageError}</p><Button onClick={() => window.location.reload()}>Retry storage connection</Button></Status>
        : !store ? <Status>Opening native library…</Status>
        : route.page === "native-library" ? <NativeLibrary store={store} onNavigate={onNavigate} onActivity={reportActivity}/>
        : <RevisionWorkspace key={revisionKey(route)} store={store} route={route} onNavigate={onNavigate} onActivity={reportActivity}/>}
      <footer className="sc-footer"><span>Browser data may be cleared · Keep a backup.</span>
        <span>{offlineReady ? "Offline assets ready" : "Offline readiness not confirmed"}</span></footer>
    </main>
  </div>;
}
