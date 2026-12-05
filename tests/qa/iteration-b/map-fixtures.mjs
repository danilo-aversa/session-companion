// Independent synthetic state/visibility scenario. Source DTO per B contract;
// exact geometry validation is a separate gate.
export const scope={id:"qa-observatory",revision:"r1",mapId:"observatory",sessionId:"qa-session-a"};
export const rectangle=(x,y,width,height)=>({kind:"rectangle",bounds:{x,y,width,height}});
const region=(id,label,x,y,w,h,isolated=false)=>({id,label,geometry:rectangle(x,y,w,h),isolated});
const element=(id,kind,label,regionId,geometry,z,height,material="stone",extra={})=>({id,kind,label,regionId,geometry,z,height,material,...extra});
export function stateMap(){
 return {schemaVersion:1,id:"observatory",title:"QA_B_PRIVATE_METADATA_806",gridMm:1000,floors:[
  {id:"lower",label:"Entry",elevation:0,height:3000,bounds:{x:-1000,y:-1000,width:30000,height:20000},regions:[
   region("hall","Public Hall",0,0,6000,6000),region("QA_B_HIDDEN_ROOM_801","QA_B_PRIVATE_LABEL_802",18000,12000,5000,5000,true)
  ],elements:[
   element("room-public","room","Public hall", "hall",rectangle(0,0,6000,6000),0,3000),
   element("column-public","column","Column","hall",{kind:"circle",center:{x:2000,y:2000},radius:250},0,3000),
   element("QA_B_HIDDEN_DOOR_804","room","QA_B_PRIVATE_ENTITY_803","QA_B_HIDDEN_ROOM_801",rectangle(18000,12000,5000,5000),0,3000)
  ]},
  {id:"upper",label:"QA_B_HIDDEN_FLOOR_805",elevation:3000,height:3000,bounds:{x:0,y:0,width:10000,height:10000},regions:[region("hall","Upper hall",0,0,6000,6000)],elements:[
   element("room-upper","room","Upper hall","hall",rectangle(0,0,6000,6000),3000,3000)
  ]}
 ],connections:[]};
}
export const visibleBounds={x:0,y:0,width:6000,height:6000};
export const stateActions=[
 {kind:"reveal",floorId:"lower",regionId:"hall"},
 {kind:"blackout",value:false},
 {kind:"send",floorId:"lower",camera:null}
];
