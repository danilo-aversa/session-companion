import {rect} from "./geometry-oracle.mjs";
export const booleanCases=[
 {id:"overlap",a:{x:0,y:0,w:1000,h:1000},b:{x:500,y:0,w:1000,h:1000},expected:[3000000n,1000000n,1000000n,2000000n]},
 {id:"edge-touch",a:{x:0,y:0,w:1000,h:1000},b:{x:1000,y:0,w:1000,h:1000},expected:[4000000n,0n,2000000n,4000000n]},
 {id:"point-touch",a:{x:0,y:0,w:1000,h:1000},b:{x:1000,y:1000,w:1000,h:1000},expected:[4000000n,0n,2000000n,4000000n]},
 {id:"coincident",a:{x:0,y:0,w:1000,h:1000},b:{x:0,y:0,w:1000,h:1000},expected:[2000000n,2000000n,0n,0n]},
 {id:"contained",a:{x:0,y:0,w:1000,h:1000},b:{x:100,y:100,w:800,h:800},expected:[2000000n,1280000n,720000n,720000n]},
 {id:"one-mm-gap",a:{x:0,y:0,w:1000,h:1000},b:{x:1001,y:0,w:1000,h:1000},expected:[4000000n,0n,2000000n,4000000n]},
 {id:"one-mm-sliver",a:{x:0,y:0,w:1000,h:1000},b:{x:999,y:0,w:1000,h:1000},expected:[3998000n,2000n,1998000n,3996000n]},
 {id:"large-coordinates",a:{x:998000,y:-1000000,w:1000,h:1000},b:{x:998999,y:-1000000,w:1000,h:1000},expected:[3998000n,2000n,1998000n,3996000n]}
];
export const segments=[
 {id:"cross",points:[[0,0],[1000,1000],[0,1000],[1000,0]],expected:"cross"},
 {id:"endpoint",points:[[0,0],[1000,0],[1000,0],[2000,1000]],expected:"touch"},
 {id:"collinear-overlap",points:[[0,0],[1000,0],[999,0],[2000,0]],expected:"overlap"},
 {id:"coincident-reverse",points:[[0,0],[1000,0],[1000,0],[0,0]],expected:"overlap"},
 {id:"parallel-mm",points:[[0,0],[1000,0],[0,1],[1000,1]],expected:"disjoint"},
 {id:"near-collinear-cross",points:[[-1000000,-1],[1000000,1],[-1000000,0],[1000000,0]],expected:"cross"},
 {id:"collinear-gap",points:[[0,0],[1000,0],[1001,0],[2000,0]],expected:"disjoint"}
];
export const polygons={
 concave:{outer:[[0,0],[4000,0],[4000,1000],[1000,1000],[1000,4000],[0,4000]],holes:[],area2:14000000n},
 hole:{outer:rect(0,0,5000,5000),holes:[rect(1000,1000,3000,3000).reverse()],area2:32000000n},
 tiny:{outer:rect(999999,999999,1,1),holes:[],area2:2n}
};
export const invalidRings=[
 {id:"bowtie",outer:[[0,0],[1000,1000],[0,1000],[1000,0]],holes:[]},
 {id:"zero-area",outer:[[0,0],[1000,0],[2000,0]],holes:[]},
 {id:"duplicate-adjacent",outer:[[0,0],[1000,0],[1000,0],[0,1000]],holes:[]},
 {id:"hole-outside",outer:rect(0,0,1000,1000),holes:[rect(900,900,200,200).reverse()]},
 {id:"hole-touch",outer:rect(0,0,1000,1000),holes:[rect(0,200,100,100).reverse()]},
 {id:"overlapping-holes",outer:rect(0,0,1000,1000),holes:[rect(100,100,400,400).reverse(),rect(300,300,400,400).reverse()]},
 {id:"nested-holes",outer:rect(0,0,1000,1000),holes:[rect(100,100,800,800).reverse(),rect(200,200,200,200).reverse()]},
 {id:"nonfinite",outer:[[0,0],[1000,Infinity],[0,1000]],holes:[]},
 {id:"noninteger",outer:[[0,0],[1000,0.5],[0,1000]],holes:[]},
 {id:"beyond-domain",outer:rect(1000001,0,100,100),holes:[]}
];
export const privacyMarkers=["QA_B_HIDDEN_ROOM_801","QA_B_PRIVATE_LABEL_802","QA_B_PRIVATE_ENTITY_803","QA_B_HIDDEN_DOOR_804","QA_B_HIDDEN_FLOOR_805","QA_B_PRIVATE_METADATA_806","QA_B_PRIVATE_BACKLINK_807"];
