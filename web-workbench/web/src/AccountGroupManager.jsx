import React,{useState} from "react";
import {FolderPlus,Settings2,Trash2} from "lucide-react";
import {Button} from "./components/ui/button";
import {Input} from "./components/ui/input";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "./components/ui/dialog";
export default function AccountGroupManager({data}) {
  const [open,setOpen]=useState(false),[name,setName]=useState(""),[edits,setEdits]=useState({}),[deleting,setDeleting]=useState(null),[notice,setNotice]=useState("");
  const groups=data.status?.accountGroups||data.details?.accountGroups;
  const available=groups?.available&&data.status?.helperConnected;
  async function create(event){event.preventDefault();if(await data.change("/api/cockpit/pool/groups",{action:"create",name})){setName("");setNotice("分组已创建");}}
  async function rename(group){if(await data.change("/api/cockpit/pool/groups",{action:"rename",id:group.id,name:edits[group.id]??group.name})){setEdits(current=>{const next={...current};delete next[group.id];return next;});setNotice("分组名称已保存");}}
  async function remove(){if(await data.change("/api/cockpit/pool/groups",{action:"delete",id:deleting})){setDeleting(null);setNotice("分组已删除，账号已归入未分组");}}
  return <><Button variant="outline" disabled={!available||data.busy} onClick={()=>{setOpen(true);setNotice("");}}><Settings2/>管理分组</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent className="wb-group-dialog"><DialogHeader><DialogTitle>分组管理</DialogTitle><DialogDescription>智商检测和掉线巡检共用这些分组。删除分组后，其中的账号归入未分组。</DialogDescription></DialogHeader>
    <form onSubmit={create} className="wb-group-create"><Input aria-label="新分组名称" placeholder="输入分组名称…" value={name} maxLength={40} onChange={e=>setName(e.target.value)} required/><Button type="submit" disabled={!name.trim()||data.busy}><FolderPlus/>创建分组</Button></form>
    <div className="wb-group-list">{groups?.groups?.map(group=><div className="wb-group-editor" key={group.id}><Input aria-label={"分组 "+group.name+" 名称"} value={edits[group.id]??group.name} maxLength={40} onChange={e=>setEdits(value=>({...value,[group.id]:e.target.value}))}/><span>{group.count} 个账号</span><Button variant="outline" size="sm" disabled={data.busy||edits[group.id]===undefined||edits[group.id]===group.name||!edits[group.id]?.trim()} onClick={()=>rename(group)}>保存名称</Button><Button variant="ghost" size="icon" aria-label={"删除分组 "+group.name} disabled={data.busy} onClick={()=>setDeleting(group.id)}><Trash2/></Button></div>)}</div>
    {!groups?.groups?.length&&<p className="wb-muted">尚未创建分组，所有账号位于未分组。</p>}
    {deleting&&<div className="wb-info-note">删除“{groups?.groups?.find(row=>row.id===deleting)?.name}”并将其中账号归入未分组？<div className="wb-inline"><Button variant="destructive" size="sm" disabled={data.busy} onClick={remove}>确认删除分组</Button><Button variant="ghost" size="sm" onClick={()=>setDeleting(null)}>取消</Button></div></div>}
    {(data.error||groups?.error)&&<p role="alert" className="wb-error">{data.error||groups.error}</p>}{notice&&<p role="status" className="wb-muted">{notice}</p>}
  </DialogContent></Dialog></>;
}
