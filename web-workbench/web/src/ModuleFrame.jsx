import React from "react";
import { Button } from "./components/ui/button";
export default function ModuleFrame({items,value,onChange,children,footer}) {
  return <div className="wb-module"><nav className="wb-module-nav" aria-label="模块子导航">{items.map(([id,label])=><Button key={id} variant="ghost" className={value===id?"is-active":""} aria-current={value===id?"page":undefined} onClick={()=>onChange(id)}>{label}</Button>)}{footer&&<div className="wb-module-note">{footer}</div>}</nav><div className="wb-module-body">{children}</div></div>;
}
