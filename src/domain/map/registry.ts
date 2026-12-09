import {LAYERS,type ElementKind,type Geometry,type Layer,type Material} from "./contracts.ts";
export const MATERIALS=["stone","wood","metal","glass","neutral"] as const satisfies readonly Material[];
export const KINDS=Object.keys(LAYERS) as ElementKind[];
export const CONNECTION_KINDS=["door","passage","stairs","ramp","bridge","shaft","lift"] as const;
export interface RegistryEntry {layer:Layer;closed:boolean;geometries:readonly Geometry["kind"][]}
const area=["rectangle","polygon","circle","path"] as const;
export const REGISTRY:Record<ElementKind,RegistryEntry>={
 room:{layer:"architecture",closed:true,geometries:area},
 wall:{layer:"architecture",closed:false,geometries:["arc","path"]},
 door:{layer:"openings",closed:false,geometries:["path"]},
 window:{layer:"openings",closed:false,geometries:["path"]},
 column:{layer:"architecture",closed:true,geometries:["circle","rectangle","polygon"]},
 table:{layer:"furnishing",closed:true,geometries:["rectangle","circle","polygon"]},
 crate:{layer:"furnishing",closed:true,geometries:["rectangle","polygon"]},
 bed:{layer:"furnishing",closed:true,geometries:["rectangle"]},
 stairs:{layer:"infrastructure",closed:true,geometries:["rectangle","polygon"]},
 ramp:{layer:"infrastructure",closed:true,geometries:["rectangle","polygon"]},
 bridge:{layer:"infrastructure",closed:true,geometries:["rectangle","polygon"]},
 shaft:{layer:"infrastructure",closed:true,geometries:["rectangle","polygon","circle"]},
 lift:{layer:"infrastructure",closed:true,geometries:["rectangle","polygon"]},
 "vertical-opening":{layer:"infrastructure",closed:true,geometries:area},
 platform:{layer:"architecture",closed:true,geometries:area},
 barrier:{layer:"architecture",closed:false,geometries:["arc","path"]},
 mechanism:{layer:"infrastructure",closed:true,geometries:["rectangle","circle","polygon"]},
 terrain:{layer:"architecture",closed:true,geometries:area},
 conduit:{layer:"infrastructure",closed:false,geometries:["arc","path"]}
};
