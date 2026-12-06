import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { Glyph, Sigil, type GlyphName } from "./artwork";

export type Theme = "light" | "dark";
export type NavItem = { id: string; label: string; icon?: GlyphName; iconOnly?: boolean };
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger"; icon?: GlyphName };

export function Button({ variant = "secondary", className = "", type = "button", icon, children, ...props }: ButtonProps) {
  return <button {...props} type={type} className={`sc-button sc-button--${variant} ${className}`}>{icon && <Glyph name={icon}/>}{children}</button>;
}

/** A real native button; visible text is reserved for its accessible tooltip. */
export function IconButton({ label, icon, className = "", ...props }: Omit<ButtonProps, "children" | "icon" | "aria-label" | "title"> & { label: string; icon: GlyphName }) {
  return <Button {...props} icon={icon} aria-label={label} title={label} className={`sc-icon-button ${className}`}/>;
}

export function Field({ label, children, compact = false }: { label: string; children: ReactNode; compact?: boolean }) {
  return <label className="sc-field"><span className={compact ? "sc-visually-hidden" : "sc-label"}>{label}</span>{children}</label>;
}

export function FileInput({ label, description, accept = ".json,application/json", disabled = false, compact = false, onFile }: {
  label: string; description?: string; accept?: string; disabled?: boolean; compact?: boolean; onFile: (file: File) => void;
}) {
  const hintId = useId();
  return <div className="sc-file-field">
    <Field label={label} compact={compact}><input className="sc-file" type="file" accept={accept} disabled={disabled}
      aria-describedby={description ? hintId : undefined}
      onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) onFile(file);
      }} /></Field>
    {description && <p className="sc-meta" id={hintId}>{description}</p>}
  </div>;
}

export function Status({ tone = "info", children }: { tone?: "info" | "success" | "error"; children: ReactNode }) {
  return <div className={`sc-status sc-status--${tone}`} role={tone === "error" ? "alert" : "status"}><Glyph name={tone === "error" ? "warning" : tone === "success" ? "check" : "info"}/><div className="sc-status-copy">{children}</div></div>;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return <section className="sc-empty"><div className="sc-empty-mark"><Sigil/></div><div className="sc-empty-copy"><h2>{title}</h2>{children && <div>{children}</div>}</div></section>;
}

export function Nav({ items, current, onNavigate, disabled = false, label = "Main navigation" }: {
  items: readonly NavItem[]; current: string; onNavigate: (id: string) => void; disabled?: boolean; label?:string;
}) {
  return <nav className="sc-nav" aria-label={label}>
    {items.map(item => {
      const currentPage = current === item.id ? "page" : undefined;
      return item.iconOnly && item.icon
        ? <IconButton key={item.id} label={item.label} icon={item.icon} aria-current={currentPage}
            disabled={disabled} onClick={() => onNavigate(item.id)}/>
        : <Button key={item.id} {...(item.icon ? { icon: item.icon } : {})} aria-current={currentPage}
            disabled={disabled} onClick={() => onNavigate(item.id)}>{item.label}</Button>;
    })}
  </nav>;
}

export function ConfirmDialog({ title, children, confirmLabel, onConfirm, onCancel, pending = false, confirmDisabled = false, confirmVariant = "danger" }: {
  title: string; children: ReactNode; confirmLabel: string; onConfirm: () => void; onCancel: () => void; pending?: boolean; confirmDisabled?: boolean; confirmVariant?: "primary" | "danger";
}) {
  const dialog = useRef<HTMLDialogElement>(null), previous = useRef<HTMLElement|null>(null);
  const titleId = useId(), descriptionId = useId(), [fallback,setFallback] = useState<Theme|null>(null);
  const cancel = useRef({pending,onCancel}); cancel.current={pending,onCancel};
  function restore(){const node=previous.current;if(node?.isConnected&&!node.matches(":disabled"))node.focus();}
  useEffect(() => {
    const node=dialog.current;
    if(!node)return;
    previous.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    let native=false;
    try{if(typeof node.showModal==="function"){if(!node.open)node.showModal();native=true;}}catch{/* unsupported modal API; portal fallback below */}
    if(!native){const theme=node.closest("[data-theme]")?.getAttribute("data-theme")==="dark"?"dark":"light";setFallback(theme);return;}
    (node.querySelector<HTMLElement>("[data-dialog-cancel]:not([disabled])")??node).focus();
    return()=>{if(node.open&&typeof node.close==="function")node.close();restore();};
  },[]);
  useEffect(()=>{
    if(!fallback)return;const node=dialog.current;if(!node)return;
    const candidates=()=>Array.from(node.querySelectorAll<HTMLElement>("button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),a[href],[tabindex='0']")).filter(el=>el.getClientRects().length>0);
    const focusFirst=()=>{(candidates()[0]??node).focus();};
    const key=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();event.stopPropagation();if(!cancel.current.pending)cancel.current.onCancel();return;}
      if(event.key!=="Tab")return;
      const list=candidates(),first=list[0],last=list[list.length-1];
      if(!first||!last){event.preventDefault();node.focus();return;}
      const outside=!node.contains(document.activeElement);
      if(event.shiftKey&&(outside||document.activeElement===first)){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&(outside||document.activeElement===last)){event.preventDefault();first.focus();}
    };
    const focus=(event:FocusEvent)=>{if(event.target instanceof Node&&!node.contains(event.target))focusFirst();};
    document.addEventListener("keydown",key,true);document.addEventListener("focusin",focus,true);const safe=node.querySelector<HTMLElement>("[data-dialog-cancel]:not([disabled])");if(safe)safe.focus();else focusFirst();
    return()=>{document.removeEventListener("keydown",key,true);document.removeEventListener("focusin",focus,true);restore();};
  },[fallback]);
  const content=<dialog ref={dialog} className="sc-dialog" role="dialog" data-variant={confirmVariant} open={fallback?true:undefined} tabIndex={-1} aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} aria-busy={pending}
    onCancel={event=>{event.preventDefault();if(!pending)onCancel();}}>
    <div className="sc-dialog-heading"><span className="sc-dialog-mark"><Glyph name={confirmVariant==="danger"?"warning":"check"}/></span><h2 id={titleId}>{title}</h2></div><div className="sc-dialog-content" id={descriptionId}>{children}</div>
    <div className="sc-actions sc-dialog-actions">
      <Button data-dialog-cancel="" disabled={pending} onClick={onCancel}>Cancel</Button>
      <Button variant={confirmVariant} disabled={pending||confirmDisabled} onClick={onConfirm}>{pending?"Working…":confirmLabel}</Button>
    </div>
  </dialog>;
  // The fallback portal escapes sheet transforms and clipped fold bodies.
  // Normal browsers keep the original native modal/top-layer behavior.
  return fallback?createPortal(<div className="sc-theme sc-dialog-portal" data-theme={fallback}>{content}</div>,document.body):content;
}
