import {describe,it,expect,vi} from "vitest";
import {createLiveConnection,sameCommandPreimage} from "../../src/data/live-connection.ts";
import type {Identity,LiveService,PlayerSnapshot,SnapshotResult} from "../../src/domain/live/contracts.ts";
const sessionId="a0000000-0000-4000-8000-000000000001";
const uid="a0000000-0000-4000-8000-000000000002";
const other="a0000000-0000-4000-8000-000000000003";
const identity:Identity={uid,anonymous:true};
const snapshot=(version:number):SnapshotResult=>({kind:"snapshot",snapshot:{id:sessionId,version,status:"active",capability:"player",character:null} satisfies PlayerSnapshot});
function setup(){
 let version=1;
 const command=vi.fn(async()=>{version=2;return {kind:"applied" as const,version:2};});
 const read=vi.fn(async()=>snapshot(version));
 const who=vi.fn(async():Promise<Identity|null>=>identity);
 const service={identity:who,snapshot:read,command} as unknown as LiveService;
 const connection=createLiveConnection(service,sessionId);
 connection.start();
 return {connection,who,read,command,setVersion:(v:number)=>{version=v;}};
}
describe("Live connection identity and compare-and-swap binding",()=>{
 it("recovers a transient identity lookup failure on initial connection, without changing bound identity",async()=>{
  const who=vi.fn(async():Promise<Identity|null>=>identity).mockRejectedValueOnce(Error("offline"));
  const read=vi.fn(async()=>snapshot(1));const connection=createLiveConnection({identity:who,snapshot:read} as unknown as LiveService,sessionId);
  try{connection.start();await vi.waitFor(()=>expect(connection.getState().status).toBe("stale"));
   await connection.refresh();expect(connection.getState().status).toBe("confirmed");expect(read).toHaveBeenCalledWith(sessionId,undefined,uid);
  }finally{connection.close();}
 });
 it("a player can preflight an unrelated D version change only if its complete assigned sheet is identical",()=>{
  const character={id:other,sheet:{hp:{max:30,current:23,temp:0}}} as NonNullable<PlayerSnapshot["character"]>;
  const old:PlayerSnapshot={id:sessionId,version:1,status:"active",capability:"player",character};
  const action={kind:"hp",characterId:other,current:22,temp:0} as const;
  expect(sameCommandPreimage(old,{...old,version:2},action)).toBe(true);
  expect(sameCommandPreimage(old,{...old,version:2,character:{...character,sheet:{...character.sheet,hp:{max:30,current:21,temp:0}}}},action)).toBe(false);
  expect(sameCommandPreimage(old,{...old,version:2,character:null},action)).toBe(false);
  expect(sameCommandPreimage(old,{...old,version:2},{kind:"blackout"})).toBe(false);
 });
 it("first player dispatch uses newly confirmed unchanged sheet version and sends only once",async()=>{
  const {connection,read,command}=setup();
  try{await vi.waitFor(()=>expect(connection.getState().status).toBe("confirmed"));
   const character={id:other,sheet:{hp:{max:30,current:23,temp:0}}} as NonNullable<PlayerSnapshot["character"]>;
   const before:PlayerSnapshot={id:sessionId,version:1,status:"active",capability:"player",character};
   read.mockResolvedValueOnce({kind:"snapshot",snapshot:before});await connection.refresh();
   read.mockResolvedValueOnce({kind:"snapshot",snapshot:{...before,version:2}});
   read.mockResolvedValueOnce({kind:"snapshot",snapshot:{...before,version:3,character:{...character,sheet:{...character.sheet,hp:{max:30,current:22,temp:0}}}}});
   command.mockResolvedValueOnce({kind:"applied",version:3});await connection.send({kind:"hp",characterId:other,current:22,temp:0},before);
   expect(command).toHaveBeenCalledTimes(1);expect(command).toHaveBeenCalledWith(expect.objectContaining({expectedVersion:2}),uid);
  }finally{connection.close();}
 });
 it("binds authoritative reads and commands to the original identity",async()=>{
  const {connection,command,read}=setup();
  try{await vi.waitFor(()=>expect(connection.getState().status).toBe("confirmed"));
   expect(read).toHaveBeenCalledWith(sessionId,undefined,uid);
   await connection.send({kind:"blackout"});
   expect(command).toHaveBeenCalledWith(expect.objectContaining({expectedVersion:1}),uid);
  }finally{connection.close();}
 });
 it("after confirmed receipt obtains a new snapshot rather than reusing pre-command poll",async()=>{
 const {connection,read,command,setVersion}=setup();try{
 await vi.waitFor(()=>expect(connection.getState().status).toBe("confirmed"));
 let resolveOld!:(r:SnapshotResult)=>void;read.mockImplementationOnce(()=>new Promise(r=>{resolveOld=r;}));
 const old=connection.refresh();await vi.waitFor(()=>expect(read).toHaveBeenCalledTimes(2));
 command.mockImplementationOnce(async()=>{setVersion(2);return {kind:"applied" as const,version:2};});
 const p=connection.send({kind:"blackout"});await vi.waitFor(()=>expect(command).toHaveBeenCalled());
 resolveOld(snapshot(1));await old;await p;
 expect(connection.getState().snapshot?.version).toBe(2);expect(connection.getState().pending).toBeNull();expect(read).toHaveBeenCalledTimes(3);
 }finally{connection.close();}
 });
 it("refuses a stale rendered action when a newer snapshot arrives during identity check",async()=>{
  const {connection,who,command,setVersion}=setup();
  try{await vi.waitFor(()=>expect(connection.getState().status).toBe("confirmed"));
   let resolve!:(i:Identity)=>void;
   who.mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
   const pending=connection.send({kind:"blackout"});
   const rejected=expect(pending).rejects.toThrow("Session changed");
   setVersion(2);await connection.refresh();resolve(identity);await rejected;
   expect(command).not.toHaveBeenCalled();
  }finally{connection.close();}
 });
 it("clears state and refuses a different identity even if the cached session was confirmed",async()=>{
  const {connection,who,command}=setup();
  try{await vi.waitFor(()=>expect(connection.getState().status).toBe("confirmed"));
   who.mockResolvedValueOnce({uid:other,anonymous:true});
   await expect(connection.send({kind:"blackout"})).rejects.toThrow("Identity changed");
   expect(command).not.toHaveBeenCalled();
   expect(connection.getState()).toEqual({status:"denied",snapshot:null,pending:null});
  }finally{connection.close();}
 });
});
