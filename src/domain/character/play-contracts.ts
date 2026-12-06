import type {UseAction} from "./use-action.ts";
/** Session-only mutable sheet bookkeeping. Null is unknown/unavailable, not zero. */
export const COINS=["pp","gp","ep","sp","cp"] as const;
export type Coin=typeof COINS[number];
export type Preparation=0|1|2;
export interface HitDiePool {id:string;name:string;die:6|8|10|12;max:number;current:number}
export interface GearState {id:string;equipped:boolean|null;attuned:boolean|null}
export interface SpellPreparation {id:string;prepared:Preparation}
export interface PlayState {
 version:1;exhaustion:number|null;inspiration:boolean|null;death:{success:number|null;failure:number|null};
 concentration:boolean|null;currency:Record<Coin,number|null>;hitDice:HitDiePool[];gear:GearState[];spells:SpellPreparation[];favorites:string[];
 publicNotes:string;
}
export type PlayAction=
 UseAction| {kind:"exhaustion";value:number}|{kind:"inspiration";value:boolean}|{kind:"death";success:number;failure:number}|{kind:"concentration";value:boolean}|
 {kind:"coin";coin:Coin;value:number}|{kind:"hit-die";id:string;current:number}|
 {kind:"gear";id:string;field:"equipped"|"attuned";value:boolean}|
 {kind:"preparation";id:string;value:0|1}|{kind:"favorite";id:string;value:boolean}|{kind:"public-notes";text:string};
