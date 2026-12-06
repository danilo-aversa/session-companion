// Wire fixture independent from the production geometry/projector.
export function validProjection(version=1){
 const bounds={x:0,y:0,width:6000,height:6000};
 return {schemaVersion:1,version,blackout:false,bounds,gridMm:1000,shapes:[{kind:"room",layer:"architecture",material:"stone",shape:{closed:true,outer:[{x:0,y:0},{x:6000,y:0},{x:6000,y:6000},{x:0,y:6000}],holes:[],bounds:{...bounds}}}]};
}
export function invalidProjectionCases(){
 const cases=[
 ["wrong-version",d=>d.schemaVersion=3],
 ["v1-variant",d=>d.shapes[0].variant="brick"],
 ["v2-wrong-component-variant",d=>{d.schemaVersion=2;d.shapes[0].variant="brick";}],
 ["v2-invalid-outline",d=>{d.schemaVersion=2;d.shapes[0].outline=true;}],
 ["extra-root",d=>d.private="QA_B_PRIVATE_METADATA_806"],
 ["extra-shape",d=>d.shapes[0].label="QA_B_PRIVATE_LABEL_802"],
 ["extra-point",d=>d.shapes[0].shape.outer[0].id="QA_B_HIDDEN_ROOM_801"],
 ["blackout-geometry",d=>d.blackout=true],
 ["bad-layer",d=>d.shapes[0].layer="furnishing"],
 ["bad-kind",d=>d.shapes[0].kind="script"],
 ["bad-material",d=>d.shapes[0].material="url(https://qa.invalid/x)"],
 ["wrong-shape-closure",d=>d.shapes[0].shape.closed=false],
 ["invalid-point",d=>d.shapes[0].shape.outer[1].x=0.25],
 ["nonfinite-point",d=>d.shapes[0].shape.outer[1].x=Infinity],
 ["bad-shape-bounds",d=>d.shapes[0].shape.bounds.width=6001],
 ["zero-edge",d=>d.shapes[0].shape.outer[1]={...d.shapes[0].shape.outer[0]}],
 ["hole-outside",d=>d.shapes[0].shape.holes=[[{x:7000,y:0},{x:7000,y:100},{x:7100,y:100}]]],
 ["negative-version",d=>d.version=-1],
 ["unknown-field",d=>d.shapes[0].shape.svg="<svg onload='alert(1)'/>"],
 ["oversize-shape-array",d=>d.shapes=Array.from({length:8193},()=>d.shapes[0])],
 ["empty-visible",d=>d.shapes=[]],
 ["undisclosed-view-extent",d=>d.bounds={x:-1000,y:-1000,width:30000,height:20000}],
 ["zero-area-bowtie",d=>d.shapes[0].shape.outer=[{x:0,y:0},{x:6000,y:6000},{x:0,y:6000},{x:6000,y:0}]],
 ["duplicate-closed-endpoint",d=>d.shapes[0].shape.outer.push({...d.shapes[0].shape.outer[0]})]
 ];
 return cases.map(([id,mutate])=>{const dto=validProjection();mutate(dto);return {id,dto};});
}
