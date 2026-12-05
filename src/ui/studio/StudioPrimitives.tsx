import { useId, type ReactNode, type TextareaHTMLAttributes } from "react";
import { Button, Field, TextInput } from "..";

export function StudioPanel({title,action,children}:{title:string;action?:ReactNode;children:ReactNode}){
 const id=useId();
 return <section className="sc-e-panel" aria-labelledby={id}><div className="sc-e-panel-heading"><h2 id={id}>{title}</h2>{action}</div>{children}</section>;
}
export function SourceArea({label,className="",...props}:TextareaHTMLAttributes<HTMLTextAreaElement>&{label:string}){
 return <Field label={label}><textarea {...props} className={("sc-e-textarea "+className).trim()}/></Field>;
}
export function StudioText({label,value,onChange,disabled=false,maxLength=256}:{label:string;value:string;onChange:(value:string)=>void;disabled?:boolean;maxLength?:number}){
 return <Field label={label}><TextInput value={value} maxLength={maxLength} disabled={disabled} onChange={event=>onChange(event.currentTarget.value)}/></Field>;
}
/** A controlled, native integer field. Blank input is not coerced into a stored zero. */
export function StudioInteger({label,value,onChange,disabled=false}:{label:string;value:number;onChange:(value:number)=>void;disabled?:boolean}){
 return <Field label={label}><TextInput type="number" step={1} value={Number.isSafeInteger(value)?String(value):""} disabled={disabled} onChange={event=>{const value=event.currentTarget.value;if(/^-?\d+$/.test(value)){const number=Number(value);if(Number.isSafeInteger(number))onChange(number);}}}/></Field>;
}
export function StudioToggle({label,value,onChange,disabled=false}:{label:string;value:boolean;onChange:(value:boolean)=>void;disabled?:boolean}){
 return <Button aria-pressed={value} disabled={disabled} onClick={()=>onChange(!value)}>{label} · {value?"Yes":"No"}</Button>;
}
export function FileTree({paths,selected,changed,onSelect,disabled=false}:{paths:readonly string[];selected:string;changed:ReadonlySet<string>;onSelect:(path:string)=>void;disabled?:boolean}){
 return <nav aria-label="Draft source files" className="sc-e-file-tree">{paths.map(path=><Button key={path} aria-current={path===selected?"page":undefined} disabled={disabled} onClick={()=>onSelect(path)}><span>{path}</span>{changed.has(path)&&<span className="sc-meta">Modified</span>}</Button>)}</nav>;
}
