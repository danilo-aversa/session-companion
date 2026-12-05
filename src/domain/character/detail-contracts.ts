/** Versioned, inert character-sheet metadata. No runtime HTML, links, code or formulas are executed. */
export type DetailVisibility="player"|"private";
export type DetailKind="spell"|"feature"|"weapon"|"equipment"|"consumable"|"tool"|"loot"|"container"|"class"|"subclass"|"species"|"background"|"other";
export interface DetailField {label:string;value:string;visibility:DetailVisibility}
export interface DetailActivity {id:string;name:string;kind:string;visibility:DetailVisibility;fields:DetailField[];description:string;publicDescription:string}
export interface DetailEntry {id:string;name:string;kind:DetailKind;visibility:DetailVisibility;fields:DetailField[];description:string;publicDescription:string;activities:DetailActivity[]}
export interface DetailSection {id:string;title:string;visibility:DetailVisibility;fields:DetailField[];description:string;publicDescription:string}
export interface SheetDetails {version:1;sections:DetailSection[];entries:DetailEntry[]}
export const DETAIL_LIMITS={bytes:768*1024,entries:512,sections:32,activities:64,fields:64,description:65536,field:2048} as const;
export const DETAIL_KINDS=["spell","feature","weapon","equipment","consumable","tool","loot","container","class","subclass","species","background","other"] as const;
