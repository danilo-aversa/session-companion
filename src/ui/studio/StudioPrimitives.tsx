import { useEffect,useId,useRef,useState, type ReactNode, type TextareaHTMLAttributes } from "react";
import { Button, Field, TextInput } from "..";

export function StudioPanel({title,action,children}:{title:string;action?:ReactNode;children:ReactNode}){
 const id=useId();
 return <section className="sc-e-panel" aria-labelledby={id}><div className="sc-e-panel-heading"><h2 id={id}>{title}</h2>{action}</div>{children}</section>;
}
export function SourceArea({label,className="",focusLine,focusRequest,...props}:TextareaHTMLAttributes<HTMLTextAreaElement>&{label:string;focusLine?:number|undefined;focusRequest?:number}){
 const ref=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{
  const node=ref.current;if(!node||focusLine===undefined||focusLine<1||!Number.isSafeInteger(focusLine))return;
  const lines=node.value.split("\n");let start=0;const index=Math.min(focusLine-1,lines.length-1);
  for(let i=0;i<index;i++)start+=lines[i]!.length+1;
  node.focus();node.setSelectionRange(start,start+lines[index]!.length);
  const height=parseFloat(getComputedStyle(node).lineHeight);if(Number.isFinite(height))node.scrollTop=Math.max(0,index*height-height*2);
 },[focusLine,focusRequest]);
 return <Field label={label}><textarea {...props} ref={ref} aria-label={label} className={("sc-e-textarea "+className).trim()}/></Field>;
}
export function StudioText({label,value,onChange,disabled=false,maxLength=256}:{label:string;value:string;onChange:(value:string)=>void;disabled?:boolean;maxLength?:number}){
 return <Field label={label}><TextInput value={value} maxLength={maxLength} disabled={disabled} onChange={event=>onChange(event.currentTarget.value)}/></Field>;
}
/** A controlled, native integer field. Blank input is not coerced into a stored zero. */
export function StudioInteger({label,value,onChange,disabled=false}:{label:string;value:number;onChange:(value:number)=>void;disabled?:boolean}){
 const [incomplete,setIncomplete]=useState<string|null>(null);
 useEffect(()=>setIncomplete(null),[value]);
 return <div className="sc-e-stack"><Field label={label}><TextInput inputMode="numeric" value={incomplete??(Number.isSafeInteger(value)?String(value):"")} disabled={disabled} aria-invalid={incomplete!==null} onBlur={()=>setIncomplete(null)} onChange={event=>{const text=event.currentTarget.value;if(/^-?\d+$/.test(text)&&Number.isSafeInteger(Number(text))){setIncomplete(null);onChange(Number(text));}else setIncomplete(text);}}/></Field>{incomplete!==null&&<span className="sc-meta">Enter an integer; last staged value retained.</span>}</div>;
}
export function StudioToggle({label,value,onChange,disabled=false}:{label:string;value:boolean;onChange:(value:boolean)=>void;disabled?:boolean}){
 return <Button aria-pressed={value} disabled={disabled} onClick={()=>onChange(!value)}>{label} · {value?"Yes":"No"}</Button>;
}
export function FileTree({paths,selected,changed,onSelect,disabled=false}:{paths:readonly string[];selected:string;changed:ReadonlySet<string>;onSelect:(path:string)=>void;disabled?:boolean}){
 return <nav aria-label="Draft source files" className="sc-e-file-tree">{paths.map(path=><Button key={path} aria-current={path===selected?"page":undefined} disabled={disabled} onClick={()=>onSelect(path)}><span>{path}</span>{changed.has(path)&&<span className="sc-meta">Modified</span>}</Button>)}</nav>;
}
