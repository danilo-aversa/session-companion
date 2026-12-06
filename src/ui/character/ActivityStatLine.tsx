import type {ActivityStatValue} from "../../domain/character/activity-stats";
import {formatModifier} from "./edit-values";
export function ActivityStatLine({stat}:{stat:ActivityStatValue|undefined}){
 if(!stat)return null;
 return <div className="sc-c-row"><span>{stat.kind==="attack"?"Attack modifier":"Save DC"}</span><strong>{stat.value===null?"Review required":stat.kind==="attack"?formatModifier(stat.value):stat.value}</strong></div>;
}
