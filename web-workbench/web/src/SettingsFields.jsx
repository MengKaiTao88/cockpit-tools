import React from "react";
import { Input } from "./components/ui/input";
import { Switch } from "./components/ui/switch";
export function Field({label,children,note}) {return <label className="wb-field">{label}{children}{note&&<small className="wb-muted">{note}</small>}</label>;}
export function NumberField({label,value,onChange,min=0,max=10080,note}) {return <Field label={label} note={note}><Input aria-label={label} type="number" min={min} max={max} value={value??""} onChange={e=>onChange(e.target.value===""?"":Number(e.target.value))} required /></Field>;}
export function SelectField({label,value,onChange,options}) {return <Field label={label}><select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{options.map(([id,text])=><option value={id} key={id}>{text}</option>)}</select></Field>;}
export function ToggleField({label,note,checked,onChange,disabled}) {return <div className="wb-toggle-field"><div><strong>{label}</strong>{note&&<p>{note}</p>}</div><Switch aria-label={label} checked={Boolean(checked)} onCheckedChange={onChange} disabled={disabled} /></div>;}
