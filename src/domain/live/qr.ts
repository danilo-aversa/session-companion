import {qrcode} from "./vendor/qrcode.mjs";
import {privateLanIPv4,PUBLIC_APP} from "../../data/native-host.ts";
/** Exact locally encoded ASCII invitation; no external service and no HTML generation. */
async function matrix(link:string,diagnostic:boolean):Promise<readonly (readonly boolean[])[]>{
 const url=new URL(link);const local=/^#\/live\/join\/(local|local-reader)\/([0-9.]{7,15})\/[a-f0-9]{64}\/[a-f0-9]{64}(\/[a-f0-9]{32})?$/.exec(url.hash);const native=!!local&&url.origin+url.pathname===PUBLIC_APP&&privateLanIPv4(local[2])&&(local[1]==="local-reader")===!!local[3];const loopback=["localhost","127.0.0.1","[::1]"].includes(url.hostname);
 if((url.protocol!=="https:"&&!(url.protocol==="http:"&&loopback))||url.username||url.password||url.search!==(diagnostic?"?transport=supabase-diagnostic":"")||!native&&!(diagnostic?/^#\/live\/join\/(reader|projection|player)\/[a-f0-9]{64}$/:/^#\/live\/join\/(?:(?:reader|projection|player|table)\/[a-f0-9]{64}|table-reader\/[a-f0-9]{64}\/[a-f0-9]{32})$/).test(url.hash)||url.href.length>512||/[^\x20-\x7e]/.test(url.href))throw Error("Invalid invitation QR link");
 const qr=qrcode(0,"M");qr.addData(url.href,"Byte");qr.make();const size=qr.getModuleCount();if(size<21||size>177)throw Error("QR matrix out of bounds");
 return Array.from({length:size},(_,y)=>Array.from({length:size},(_,x)=>qr.isDark(y,x)));
}

export function inviteQrMatrix(link:string){return matrix(link,false)}
/** Only the exact explicit legacy diagnostic selector may accompany a diagnostic invitation. */
export function diagnosticInviteQrMatrix(link:string){return matrix(link,true)}
