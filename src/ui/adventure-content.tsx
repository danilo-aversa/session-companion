import { useEffect, useState, type ReactNode } from "react";
import type { Block, Inline, NativeStore, RevisionKey, EntityRef, Position, Visibility } from "../domain/adventure/contracts";
import type { MapLink } from "../domain/map/contracts";
import { nativeHash } from "../app/native-router";
import { RouteLink, ReferenceLink, SemanticBlock, ScrollTable } from "./reader-primitives";

export type ReaderQueryStore=Pick<NativeStore,"getAsset"|"search"|"backlinks">;
export interface RenderContext {
  store: ReaderQueryStore;
  revision: RevisionKey;
  onEntity: (ref: EntityRef) => void;
  onSection: (position: Position) => void;
  onMap?: (ref: MapLink) => void;
  remote?:boolean;
}

const allowedImageTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
/** The store returns validated local bytes. Never use an imported asset path as src. */
export function LocalImage({ store, revision, assetId, alt }: {
  store: ReaderQueryStore; revision: RevisionKey; assetId: string; alt: string;
}) {
  const [result, setResult] = useState<{ url: string; error: false } | { url: null; error: true } | null>(null);
  const { id, revision: revisionId } = revision;
  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    setResult(null);
    void store.getAsset({ id, revision: revisionId }, assetId).then(blob => {
      if (!alive) return;
      if (!allowedImageTypes.has(blob.type) || blob.size === 0 || blob.size > 8 * 1024 * 1024) throw Error("Unsupported local image");
      url = URL.createObjectURL(blob);
      setResult({ url, error: false });
    }).catch(() => { if (alive) setResult({ url: null, error: true }); });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [store, id, revisionId, assetId]);
  if (!result) return <span className="sc-a-image-state" role="status">Loading image…</span>;
  if (result.error) return <span className="sc-a-image-state" role="status">Image unavailable: {alt || assetId}</span>;
  return <img src={result.url} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer"
    onError={() => setResult({ url: null, error: true })}/>;
}

/** Defence in depth: only explicit HTTPS user navigation, never an embedded remote resource. */
export function SafeExternalLink({ href, children }: { href: string; children: ReactNode }) {
  let safe: URL;
  try { safe = new URL(href); } catch { return <span>{children}</span>; }
  if (safe.protocol !== "https:" || safe.username || safe.password || Array.from(href).some(character => character.charCodeAt(0) <= 32)) return <span>{children}</span>;
  return <a className="sc-a-link" href={safe.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{children}</a>;
}

function InlineItem({ item, context }: { item: Inline; context: RenderContext }) {
  switch (item.kind) {
    case "text": return <>{item.text}</>;
    case "code": return <code>{item.text}</code>;
    case "emphasis": return <em><InlineContent items={item.children} context={context}/></em>;
    case "strong": return <strong><InlineContent items={item.children} context={context}/></strong>;
    case "entity": return context.remote ? <ReferenceLink onOpen={()=>context.onEntity(item.ref)}>{item.label}</ReferenceLink> : <RouteLink href={nativeHash({ page: "reference", ...context.revision, entityType: item.ref.type, entityId: item.ref.id })}
      onOpen={() => context.onEntity(item.ref)}>{item.label}</RouteLink>;
    case "section": return context.remote ? <ReferenceLink onOpen={()=>context.onSection({chapterId:item.chapterId,sectionId:item.sectionId})}>{item.label}</ReferenceLink> : <RouteLink href={nativeHash({ page: "reader", ...context.revision, chapterId: item.chapterId, sectionId: item.sectionId })}
      onOpen={() => context.onSection({ chapterId: item.chapterId, sectionId: item.sectionId })}>{item.label}</RouteLink>;
    case "map": return context.remote ? <span>{item.label}</span> : <RouteLink href={nativeHash({page:"map",...context.revision,...item.ref})}
      {...(context.onMap ? {onOpen:()=>context.onMap?.(item.ref)} : {})}>{item.label}</RouteLink>;
    case "image": return <LocalImage key={item.assetId} store={context.store} revision={context.revision} assetId={item.assetId} alt={item.alt}/>;
    case "link": return <SafeExternalLink href={item.href}>{item.label}</SafeExternalLink>;
  }
}
export function InlineContent({ items, context }: { items: Inline[]; context: RenderContext }) {
  return <>{items.map((item, index) => <InlineItem key={index} item={item} context={context}/>)}</>;
}

function BlockItem({ block, context, visibility }: { block: Block; context: RenderContext; visibility: Visibility }) {
  switch (block.kind) {
    case "paragraph": return <p><InlineContent items={block.inlines} context={context}/></p>;
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return <Tag>{block.items.map((item,index) => <li key={index}><InlineContent items={item} context={context}/></li>)}</Tag>;
    }
    case "code": return <pre><code>{block.text}</code></pre>;
    case "table": return <ScrollTable label="Adventure table"><table>
      <thead><tr>{block.header.map((cell,index) => <th key={index} scope="col"><InlineContent items={cell} context={context}/></th>)}</tr></thead>
      <tbody>{block.rows.map((row,index) => <tr key={index}>{row.map((cell,column) => <td key={column}><InlineContent items={cell} context={context}/></td>)}</tr>)}</tbody>
    </table></ScrollTable>;
    case "semantic": {
      // A child never becomes eligible through a more permissive label than its parent.
      const privateContent = visibility !== "public" || block.visibility !== "public" || block.semantic === "dm-note" || block.semantic === "secret";
      return <SemanticBlock kind={block.semantic} privateContent={privateContent}>
        <BlockContent blocks={block.blocks} context={context} visibility={privateContent ? "private" : "public"}/>
      </SemanticBlock>;
    }
  }
}
export function BlockContent({ blocks, context, visibility }: { blocks: Block[]; context: RenderContext; visibility: Visibility }) {
  return <>{blocks.map((block,index) => <BlockItem key={index} block={block} context={context} visibility={visibility}/>)}</>;
}
