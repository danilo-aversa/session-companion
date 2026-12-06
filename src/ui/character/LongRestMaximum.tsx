export function LongRestMaximum({base,current,checked,onChange,disabled}:{base:number|null|undefined;current:number|null;checked:boolean;onChange:(value:boolean)=>void;disabled:boolean}){
 if(base==null||base<1||base===current)return null;
 return <label className="sc-c-check"><input type="checkbox" checked={checked} disabled={disabled} onChange={e=>onChange(e.currentTarget.checked)}/> Restore imported base maximum ({base} HP), if temporary adjustment has ended</label>;
}
