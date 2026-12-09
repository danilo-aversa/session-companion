import type {ElementKind,MapVariant,MechanismState,MapSessionState} from "./contracts.ts";
import {fail} from "./values.ts";
export const MECHANISM_STATES={lever:["rest","engaged"],valve:["closed","partial","open"],"pressure-plate":["released","pressed"],trap:["armed","triggered","disarmed"],generator:["off","on","fault"],pump:["off","on","fault"],panel:["idle","active","fault"],container:["empty","partial","full"]} as const satisfies Record<string,readonly MechanismState[]>;
export function mechanismStates(variant:MapVariant|undefined):readonly MechanismState[]{return variant&&Object.hasOwn(MECHANISM_STATES,variant)?MECHANISM_STATES[variant as keyof typeof MECHANISM_STATES]:[];}
export function isMechanismState(variant:MapVariant|undefined,v:unknown):v is MechanismState{return typeof v==="string"&&mechanismStates(variant).includes(v as MechanismState);}
export function validateMechanismState(kind:ElementKind,variant:MapVariant|undefined,v:unknown,path:string):MechanismState{if(kind!=="mechanism"||!isMechanismState(variant,v))fail(path,"Invalid state for mechanism family");return v;}
export function currentMechanismState(e:{id:string;mechanismInitial?:MechanismState},state:Pick<MapSessionState,"mechanismOverrides">):MechanismState|undefined{return e.mechanismInitial===undefined?undefined:state.mechanismOverrides?.find(x=>x.mechanismId===e.id)?.state??e.mechanismInitial;}
export const mechanismStateLabel=(state:MechanismState)=>state[0]!.toUpperCase()+state.slice(1);
