import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";

export type Theme = "light" | "dark";
export type NavItem = { id: string; label: string };
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" };

export function Button({ variant = "secondary", className = "", type = "button", ...props }: ButtonProps) {
  return <button {...props} type={type} className={`sc-button sc-button--${variant} ${className}`} />;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="sc-field"><span className="sc-label">{label}</span>{children}</label>;
}

export function FileInput({ label, description, accept = ".json,application/json", disabled = false, onFile }: {
  label: string; description?: string; accept?: string; disabled?: boolean; onFile: (file: File) => void;
}) {
  const hintId = useId();
  return <div className="sc-file-field">
    <Field label={label}><input className="sc-file" type="file" accept={accept} disabled={disabled}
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
  return <div className={`sc-status sc-status--${tone}`} role={tone === "error" ? "alert" : "status"}>{children}</div>;
}

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return <section className="sc-empty"><h2>{title}</h2><div>{children}</div></section>;
}

export function Nav({ items, current, onNavigate, disabled = false }: {
  items: readonly NavItem[]; current: string; onNavigate: (id: string) => void; disabled?: boolean;
}) {
  return <nav className="sc-nav" aria-label="Main navigation">
    {items.map(item => <Button key={item.id} aria-current={current === item.id ? "page" : undefined}
      disabled={disabled} onClick={() => onNavigate(item.id)}>{item.label}</Button>)}
  </nav>;
}

export function ConfirmDialog({ title, children, confirmLabel, onConfirm, onCancel, pending = false }: {
  title: string; children: ReactNode; confirmLabel: string; onConfirm: () => void; onCancel: () => void; pending?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const node = dialog.current;
    const previous = document.activeElement;
    if (!node) return;
    if (!node.open) node.showModal();
    node.querySelector("button")?.focus();
    return () => {
      if (node.open) node.close();
      if (previous instanceof HTMLElement && previous.isConnected && !previous.matches(":disabled")) previous.focus();
    };
  }, []);
  return <dialog ref={dialog} className="sc-dialog" aria-labelledby={titleId} aria-describedby={descriptionId} aria-busy={pending}
    onCancel={event => { event.preventDefault(); if (!pending) onCancel(); }}>
    <h2 id={titleId}>{title}</h2><div className="sc-dialog-content" id={descriptionId}>{children}</div>
    <div className="sc-actions sc-dialog-actions">
      <Button disabled={pending} onClick={onCancel}>Cancel</Button>
      <Button variant="danger" disabled={pending} onClick={onConfirm}>{pending ? "Working…" : confirmLabel}</Button>
    </div>
  </dialog>;
}
