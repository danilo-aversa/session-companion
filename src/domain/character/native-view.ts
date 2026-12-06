import type {CharacterSource} from "./contracts.ts";
import type {SheetDetails,DetailEntry,DetailField} from "./detail-contracts.ts";
import type {PlayState} from "./play-contracts.ts";
/** Old native archives retain exact bytes. Only explicit canonical fields are projected. */
export function minimalNativeDetails(source:CharacterSource):SheetDetails{
 const entries:DetailEntry[]=[];
 const add=(id:string,name:string,kind:DetailEntry["kind"],visibility:DetailEntry["visibility"],fields:DetailField[])=>{if(entries.length<512&&!entries.some(e=>e.id===id))entries.push({id,name,kind,visibility,fields,description:"",publicDescription:"",activities:[]});};
 const row=(label:string,value:string,visibility:DetailField["visibility"]="player"):DetailField=>({label,value,visibility});
 for(const s of source.spells)add(s.id,s.name,"spell",s.visibility,[row("Level",String(s.level),s.visibility),...(s.classId&&source.classes.some(c=>c.id===s.classId)?[row("Casting class",source.classes.find(c=>c.id===s.classId)!.name,s.visibility)]:[])]);
 for(const i of source.items)add(i.id,i.name,"other",i.visibility,i.weightLb===null?[]:[row("Weight per item",String(i.weightLb)+" lb",i.visibility)]);
 for(const c of source.classes)add(c.id,c.name,"class","player",[row("Levels",String(c.level)),row("Spell progression",c.progression),...(c.ability?[row("Spellcasting ability",c.ability)]:[])]);
 return {version:1,sections:[],entries};
}
export function emptyNativePlay():PlayState{return {version:1,exhaustion:null,inspiration:null,death:{success:null,failure:null},concentration:null,currency:{pp:null,gp:null,ep:null,sp:null,cp:null},hitDice:[],gear:[],spells:[],favorites:[],publicNotes:""};}
