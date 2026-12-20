import React,{useEffect,useState} from "react";
import {Button} from "./components/ui/button";
import {Input} from "./components/ui/input";
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from "./components/ui/card";
import {generateTotp} from "./totp-local.mjs";
export default function LocalTotp() {
  const [secret,setSecret]=useState(""),[code,setCode]=useState(""),[seconds,setSeconds]=useState(30),[error,setError]=useState(""),[copied,setCopied]=useState(false);
  useEffect(()=>{let stopped=false;async function tick(){setSeconds(30-Math.floor(Date.now()/1000)%30);if(!secret){setCode("");setError("");return;}try{const value=await generateTotp(secret);if(!stopped){setCode(value);setError("");}}catch(e){if(!stopped){setCode("");setError(e.message);}}}void tick();const timer=setInterval(tick,1000);return()=>{stopped=true;clearInterval(timer);};},[secret]);
  return <Card className="wb-panel"><CardHeader><div><CardTitle>本地 2FA 验证码工具</CardTitle><CardDescription>密钥仅在当前页面内存中使用，离开此页即清除，不上传也不保存。</CardDescription></div></CardHeader><CardContent><label className="wb-field">2FA 密钥或 otpauth 链接<Input type="password" aria-label="本地 2FA 密钥" autoComplete="off" value={secret} onChange={e=>{setSecret(e.target.value);setCopied(false);}} /></label><div className="wb-totp-code">{code||"— — — — — —"}</div><p className="wb-muted">{code?seconds+" 秒后更新":"填写密钥生成验证码"}</p><div className="wb-inline"><Button disabled={!code} onClick={async()=>{try{await navigator.clipboard.writeText(code);setCopied(true);}catch{setError("复制失败，请手动复制验证码");}}}>{copied?"已复制":"复制验证码"}</Button><Button variant="outline" onClick={()=>{setSecret("");setCode("");setCopied(false);}}>清空</Button></div>{error&&<p role="alert" className="wb-error">{error}</p>}</CardContent></Card>;
}
