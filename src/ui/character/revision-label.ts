/** Short display label only; persisted keys always use the complete revision. */
export function characterRevisionLabel(revision:string):string{return /^[a-f0-9]{64}$/.test(revision)?"Revision "+revision.slice(0,12):revision;}
