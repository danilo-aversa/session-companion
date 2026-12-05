// Independent literal expected values. Based on official Basic Rules 2024
// Character Advancement, Playing the Game, Equipment, Rules Glossary and
// multiclass Spellcasting/Warlock tables. No production calculation imports.
export const abilities=[
 [1,-5],[2,-4],[3,-4],[7,-2],[8,-1],[9,-1],[10,0],[11,0],[12,1],
 [13,1],[14,2],[15,2],[16,3],[17,3],[18,4],[19,4],[20,5],[21,5],[29,9],[30,10]
];
export const levels=[
 [1,2,0,300],[4,2,2700,6500],[5,3,6500,14000],[8,3,34000,48000],
 [9,4,48000,64000],[12,4,100000,120000],[13,5,120000,140000],
 [16,5,195000,225000],[17,6,225000,265000],[19,6,305000,355000],[20,6,355000,null]
];
// Negative odd scores must floor, not truncate. Half proficiency rounds down.
// These cases are scenario observations, not a feature catalog.
export const checks=[
 {score:9,level:5,proficiency:0,expected:-1},
 {score:9,level:5,proficiency:0.5,expected:0},
 {score:9,level:5,proficiency:1,expected:2},
 {score:9,level:5,proficiency:2,expected:5},
 {score:18,level:9,proficiency:2,expected:12},
 {score:1,level:1,proficiency:1,expected:-3},
 {score:30,level:20,proficiency:2,expected:22}
];
export const armor=[
 {id:"unarmored-low",dex:7,kind:"none",base:10,shield:false,expected:8},
 {id:"unarmored-high",dex:18,kind:"none",base:10,shield:false,expected:14},
 {id:"light",dex:18,kind:"light",base:12,shield:true,expected:18},
 {id:"medium-cap",dex:20,kind:"medium",base:15,shield:true,expected:19},
 {id:"medium-negative",dex:7,kind:"medium",base:14,shield:false,expected:12},
 {id:"heavy-ignore-dex",dex:7,kind:"heavy",base:18,shield:true,expected:20}
];
export const spellAttacks=[
 {score:8,level:1,attack:1,dc:9},{score:16,level:5,attack:6,dc:14},
 {score:20,level:17,attack:11,dc:19},{score:1,level:1,attack:-3,dc:5}
];
export const carrying=[
 {strength:9,size:"tiny",expected:67.5},{strength:9,size:"small",expected:135},
 {strength:15,size:"medium",expected:225},{strength:15,size:"large",expected:450},
 {strength:15,size:"huge",expected:900},{strength:15,size:"gargantuan",expected:1800}
];
// Only selected independently checked rows, not a copied compendium.
// Slot arrays omit trailing zero levels. Pact level/count tracked separately.
export const casters=[
 {id:"martial",classes:[["fighter",8,"none"]],level:8,slots:[],pact:null},
 {id:"wizard-5",classes:[["wizard",5,"full"]],level:5,slots:[4,3,2],pact:null},
 {id:"paladin-1",classes:[["paladin",1,"half"]],level:1,slots:[2],pact:null},
 {id:"ranger-4-sorcerer-3",classes:[["ranger",4,"half"],["sorcerer",3,"full"]],level:7,slots:[4,3,2],pact:null},
 {id:"paladin-3-wizard-2",classes:[["paladin",3,"half"],["wizard",2,"full"]],level:5,slots:[4,3],pact:null},
 {id:"ek-4-wizard-2",classes:[["fighter",4,"third"],["wizard",2,"full"]],level:6,slots:[4,2],pact:null},
 {id:"warlock-5",classes:[["warlock",5,"pact"]],level:5,slots:[],pact:{level:3,count:2}},
 {id:"wizard-5-warlock-3",classes:[["wizard",5,"full"],["warlock",3,"pact"]],level:8,slots:[4,3,2],pact:{level:2,count:2}},
 {id:"wizard-17-warlock-3",classes:[["wizard",17,"full"],["warlock",3,"pact"]],level:20,slots:[4,3,3,3,2,1,1,1,1],pact:{level:2,count:2}},
 {id:"wizard-20",classes:[["wizard",20,"full"]],level:20,slots:[4,3,3,3,3,2,2,1,1],pact:null},
 {id:"warlock-17",classes:[["warlock",17,"pact"]],level:17,slots:[],pact:{level:5,count:4}}
];
export const privateMarkers=["QA_C_PRIVATE_SOURCE_901","QA_C_PRIVATE_NOTE_902","QA_C_MACRO_903","QA_C_EFFECT_904","QA_C_UNSUPPORTED_905","QA_C_DM_ONLY_906"];
