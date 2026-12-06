import type { Adventure, EntityRef, Position, ReaderState, RevisionKey, SearchHit } from "../domain/adventure/contracts";
import type { NativeRoute } from "../app/native-router";

export function samePosition(a: Position | null | undefined, b: Position | null | undefined): boolean {
  return !!a && !!b && a.chapterId === b.chapterId && a.sectionId === b.sectionId;
}
export function orderedPositions(adventure: Adventure): Position[] {
  return adventure.chapters.flatMap(chapter => chapter.sections.map(section => ({ chapterId: chapter.id, sectionId: section.id })));
}
export function resolvePosition(adventure: Adventure, state: ReaderState, route: Extract<NativeRoute, { page: "reader" }>): Position | null {
  const positions = orderedPositions(adventure);
  // An explicitly invalid deep link is a missing section, not an implicit resume.
  if (route.chapterId !== undefined || route.sectionId !== undefined) {
    return positions.find(p => p.chapterId === route.chapterId && p.sectionId === route.sectionId) ?? null;
  }
  return positions.find(p => samePosition(p, state.position)) ?? positions[0] ?? null;
}
export function sectionAt(adventure: Adventure, position: Position) {
  const chapter = adventure.chapters.find(c => c.id === position.chapterId);
  const section = chapter?.sections.find(s => s.id === position.sectionId);
  return chapter && section ? { chapter, section } : undefined;
}
export function entityAt(adventure: Adventure, ref: EntityRef | undefined) {
  return ref ? adventure.entities.find(e => e.id === ref.id && e.type === ref.type) : undefined;
}
export function entityLabel(type: string): string {
  return type === "npc" ? "NPC" : type.charAt(0).toUpperCase() + type.slice(1);
}
export function readerRoute(key: RevisionKey, position?: Position): NativeRoute {
  return { page: "reader", id: key.id, revision: key.revision, ...(position ?? {}) };
}
export function referenceRoute(key: RevisionKey, ref?: EntityRef): NativeRoute {
  return { page: "reference", id: key.id, revision: key.revision, ...(ref ? { entityType: ref.type, entityId: ref.id } : {}) };
}
export function hitRoute(key: RevisionKey, hit: SearchHit): NativeRoute | null {
  if (hit.kind === "entity" && hit.entity) return referenceRoute(key, hit.entity);
  if (hit.kind === "section" && hit.chapterId && hit.sectionId) return readerRoute(key, { chapterId: hit.chapterId, sectionId: hit.sectionId });
  return null;
}
export function shortText(text: string, limit = 260): string {
  const chars = Array.from(text);
  return chars.length > limit ? chars.slice(0, limit).join("") + "…" : text;
}
export function downloadBlob(bytes: Uint8Array, mediaType: string): Blob {
  return new Blob([Uint8Array.from(bytes).buffer], { type: mediaType });
}
