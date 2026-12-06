import { useEffect, useRef, useState } from "react";
import { ENTITY_TYPES, type Adventure, type Backlink, type EntityRef, type EntityType, type Position, type RevisionKey, type SearchFilter, type SearchHit } from "../domain/adventure/contracts";
import { Button, ChoiceField, EmptyState, SearchField, Status } from "../ui";
import type { ReaderQueryStore } from "../ui/adventure-content";
import { errorText } from "../ui/presentation";
import { entityAt, entityLabel, shortText } from "./adventure-presentation";

export interface ReferenceProps {
  store: ReaderQueryStore;
  adventure: Adventure;
  selected: EntityRef | undefined;
  onEntity: (ref: EntityRef) => void;
  onSection: (position: Position) => void;
  initialSearch?: boolean;
  compact?: boolean;
}
type Scope = "all" | "section" | "entity";

function TargetButton({ hit, onEntity, onSection }: {
  hit: SearchHit | Backlink; onEntity: ReferenceProps["onEntity"]; onSection: ReferenceProps["onSection"];
}) {
  const entity = hit.entity;
  const section = hit.chapterId && hit.sectionId ? { chapterId: hit.chapterId, sectionId: hit.sectionId } : null;
  const activate = () => {
    if (hit.kind === "entity" && entity) onEntity(entity);
    else if (hit.kind === "section" && section) onSection(section);
  };
  return <Button className="sc-a-target" disabled={hit.kind === "entity" ? !entity : !section} onClick={activate}>
    <span className="sc-a-target-copy"><strong>{hit.title}</strong>
      <span className="sc-meta">{hit.kind === "entity" && entity ? entityLabel(entity.type) : "Section"}
        {"excerpt" in hit && hit.excerpt ? " · " + shortText(hit.excerpt, 180) : ""}</span></span>
  </Button>;
}

export function EntityDetail({ store, adventure, selected, onEntity, onSection }: Omit<ReferenceProps, "initialSearch" | "compact">) {
  const entity = entityAt(adventure, selected);
  const [links, setLinks] = useState<Backlink[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const { id, revision } = adventure.manifest;
  const type = selected?.type;
  const entityId = selected?.id;
  useEffect(() => {
    let alive = true;
    setLinks(null); setError(null);
    if (!type || !entityId) return;
    void store.backlinks({ id, revision }, { type, id: entityId }).then(result => {
      if (alive) setLinks(result);
    }).catch(reason => { if (alive) setError(errorText(reason)); });
    heading.current?.focus();
    return () => { alive = false; };
  }, [store, id, revision, type, entityId, retry]);

  if (!entity) return selected ? <EmptyState title="Entity not found"/> : <EmptyState title="Select an entity"/>;
  return <article className="sc-a-entity-detail" aria-label="Entity detail">
    <div className="sc-a-entity-heading">
      <h2 ref={heading} tabIndex={-1}>{entity.title}</h2>
      <div className="sc-a-entity-meta"><span className="sc-meta">{entityLabel(entity.type)}</span>
        {entity.visibility !== "public" && <span className="sc-a-private">DM only</span>}</div>
    </div>
    <p className="sc-a-description">{entity.description}</p>
    {entity.relationships.length > 0 && <section className="sc-a-entity-links" aria-label="Related entities">
      <h3>Related entities</h3>
      <ul className="sc-a-results">{entity.relationships.map((ref,index) => {
        const related = entityAt(adventure, ref);
        return <li key={ref.type + ":" + ref.id + ":" + index}><Button className="sc-a-target" onClick={() => onEntity(ref)}>
          <span className="sc-a-target-copy"><strong>{related?.title ?? ref.id}</strong><span className="sc-meta">{entityLabel(ref.type)}</span></span>
        </Button></li>;
      })}</ul>
    </section>}
    {(error||links===null||links.length>0)&&<section className="sc-a-entity-links" aria-label="Backlinks">
      <h3>Backlinks</h3>
      {error ? <Status tone="error"><p>{error}</p><Button onClick={() => setRetry(n => n + 1)}>Retry backlinks</Button></Status>
        : links === null ? <p className="sc-meta" role="status">Loading backlinks…</p>
        : links.length === 0 ? <p className="sc-meta">No backlinks.</p>
        : <ul className="sc-a-results">{links.map((link,index) => <li key={index}><TargetButton hit={link} onEntity={onEntity} onSection={onSection}/></li>)}</ul>}
    </section>}
  </article>;
}

export function ReferenceBrowser({ store, adventure, selected, onEntity, onSection, compact = false, initialSearch = false }: ReferenceProps) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [type, setType] = useState<EntityType | "all">("all");
  const [results, setResults] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [searching, setSearching] = useState(false);
  const [selectedOnly, setSelectedOnly] = useState(compact && !!selected && !initialSearch);
  const searchRegion = useRef<HTMLElement>(null);
  const [resultKey, setResultKey] = useState("");
  const revision: RevisionKey = { id: adventure.manifest.id, revision: adventure.manifest.revision };
  const id = revision.id;
  const revisionId = revision.revision;
  const needle = query.trim();
  const queryKey = JSON.stringify([needle, scope, type, retry]);
  useEffect(() => { if (compact && selected && !initialSearch) setSelectedOnly(true); }, [compact, selected?.type, selected?.id, initialSearch]);
  useEffect(() => { if (compact && !selectedOnly) searchRegion.current?.querySelector("input")?.focus(); }, [compact, selectedOnly]);

  useEffect(() => {
    let alive = true;
    setResults(null); setError(null); setResultKey(queryKey); setSearching(!!needle);
    if (!needle) return;
    const filter: SearchFilter = {
      ...(scope === "all" ? {} : { kind: scope }),
      ...(scope !== "section" && type !== "all" ? { entityType: type } : {})
    };
    const timer = window.setTimeout(() => {
      void store.search({ id, revision: revisionId }, needle, filter).then(hits => {
        if (alive) { setResults(hits); setSearching(false); }
      }).catch(reason => {
        if (alive) { setError(errorText(reason)); setSearching(false); }
      });
    }, 140);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [store, id, revisionId, needle, scope, type, retry, queryKey]);

  const entities = adventure.entities.filter(entity => type === "all" || entity.type === type);
  function openEntity(ref: EntityRef) {
    onEntity(ref);
    if (compact) setSelectedOnly(true);
  }
  return <div className={`sc-a-reference-content${compact ? " sc-a-reference-compact" : ""}`}>
    {compact && selectedOnly && <Button icon="back" onClick={() => setSelectedOnly(false)}>Search and entities</Button>}
    {!selectedOnly && <section ref={searchRegion} className="sc-a-reference-index" aria-label="Reference index">
      <SearchField value={query} onChange={setQuery} label="Search adventure"/>
      <div className="sc-a-filter-row">
        <ChoiceField label="Search scope" value={scope} onChange={value => setScope(value as Scope)}
          options={[{ value: "all", label: "All content" }, { value: "section", label: "Sections" }, { value: "entity", label: "Entities" }]}/>
        <ChoiceField label="Entity type" value={type} onChange={value => setType(value as EntityType | "all")}
          disabled={scope === "section"}
          options={[{ value: "all", label: "All types" }, ...ENTITY_TYPES.map(value => ({ value, label: entityLabel(value) }))]}/>
      </div>
      {needle ? <>
        <div className="sc-panel-heading"><h3>Search results</h3>{resultKey === queryKey && results && <span className="sc-count">{results.length}</span>}</div>
        {resultKey === queryKey && error ? <Status tone="error"><p>{error}</p><Button onClick={() => setRetry(value => value + 1)}>Retry search</Button></Status>
          : resultKey !== queryKey || searching || results === null ? <p className="sc-meta" role="status">Searching…</p>
          : results.length === 0 ? <p className="sc-meta" role="status">No results.</p>
          : <ul className="sc-a-results" aria-label="Search results">{results.map((hit,index) =>
            <li key={index}><TargetButton hit={hit} onEntity={openEntity} onSection={onSection}/></li>)}</ul>}
      </> : <>
        <div className="sc-panel-heading"><h3>Entities</h3><span className="sc-count">{entities.length}</span></div>
        {entities.length === 0 ? <p className="sc-meta">No entities of this type.</p> :
          <ul className="sc-a-entity-list" aria-label="Entities">{entities.map(entity =>
            <li key={entity.type + ":" + entity.id}><Button className="sc-a-target" aria-current={selected?.type === entity.type && selected.id === entity.id ? "true" : undefined}
              onClick={() => openEntity({ type: entity.type, id: entity.id })}>
              <span className="sc-a-target-copy"><strong>{entity.title}</strong><span className="sc-meta">{entityLabel(entity.type)}{entity.visibility !== "public" ? " · DM only" : ""}</span></span>
            </Button></li>)}</ul>}
      </>}
    </section>}
    {(!compact || selectedOnly) && <EntityDetail key={selected ? selected.type + ":" + selected.id : "none"} store={store} adventure={adventure} selected={selected} onEntity={openEntity} onSection={onSection}/>}
  </div>;
}
