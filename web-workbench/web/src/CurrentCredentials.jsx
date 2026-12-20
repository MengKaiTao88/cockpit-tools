import React,{useEffect,useRef,useState} from "react";
import {Eye,EyeOff,Copy} from "lucide-react";
import {Button} from "./components/ui/button";
export default function CurrentCredentials({job,data,scope}) {
  const [value,setValue]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
  const generation=useRef(0);
  useEffect(()=>{generation.current++;setValue(null);setBusy(false);setMessage("");setError("");return()=>{generation.current++;};},[job.id,scope]);
  useEffect(()=>{const hide=()=>{if(document.hidden){generation.current++;setValue(null);}};document.addEventListener("visibilitychange",hide);return()=>document.removeEventListener("visibilitychange",hide);},[]);
  useEffect(()=>{if(!value)return;const timer=setTimeout(()=>setValue(null),60000);return()=>clearTimeout(timer);},[value]);
  async function load(copy=false) {const current=generation.current;setBusy(true);setError("");setMessage("");try{const latest=await data.request("/api/jobs/current-credentials",{id:job.id});if(current!==generation.current)return;if(copy){await navigator.clipboard.writeText(latest.line);if(current===generation.current)setMessage("已复制最新生效资料");}else setValue(latest);}catch(e){if(current===generation.current)setError(e.message);}finally{if(current===generation.current)setBusy(false);}}
  return <section className="wb-current-credentials"><div className="wb-record-head"><strong>当前生效资料</strong><div className="wb-inline"><Button size="sm" variant="outline" disabled={busy} onClick={()=>value?setValue(null):load()}>{value?<EyeOff />:<Eye />}{value?"隐藏":"显示"}</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>load(true)}><Copy />复制最新资料</Button></div></div>
    <dl><div><dt>密码</dt><dd>{value?.password||"••••••••"}</dd></div><div><dt>2FA 密钥</dt><dd>{value?.totpSecret||"••••••••"}</dd></div></dl><p className="wb-muted">按需读取已保存的最新资料，更换未完成时提示原因；显示 60 秒后自动隐藏。</p>{message&&<p role="status">{message}</p>}{error&&<p role="alert" className="wb-error">{error}</p>}
  </section>;
}
