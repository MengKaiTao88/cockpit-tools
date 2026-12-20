import React,{useEffect,useState} from "react";
import {Save} from "lucide-react";
import {Button} from "./components/ui/button";
import {Input} from "./components/ui/input";
import {Card,CardContent,CardHeader,CardTitle,CardDescription} from "./components/ui/card";
import {Field,NumberField,ToggleField,SelectField} from "./SettingsFields";
import {SMS_POLICY_DEFAULTS} from "../../src/sms-policy-settings.mjs";

export default function SmsPolicySettings({data,onConfigure}){
  const policy=data.snapshot?.policy;
  const [draft,setDraft]=useState(SMS_POLICY_DEFAULTS),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const signature=JSON.stringify(policy);
  useEffect(()=>{if(policy&&!dirty)setDraft({...SMS_POLICY_DEFAULTS,...policy});},[signature]);
  const set=(key,value)=>{setDraft(current=>({...current,[key]:value}));setDirty(true);setNotice("");setError("");};
  async function save(event){
    event.preventDefault();setBusy(true);setError("");setNotice("");
    try{const saved=await data.request("/api/sms-policy",draft);setDraft(saved);setDirty(false);setNotice("取号策略已保存");data.reload();}
    catch(failure){setError(failure.message);}
    finally{setBusy(false);}
  }
  return <Card className="wb-panel"><CardHeader><div><CardTitle>取号与重试策略</CardTitle><CardDescription>用于 SMSBazaar 自动比价，保存在本机。保存后用于下一次取号和重试。</CardDescription></div><Button variant="outline" size="sm" onClick={onConfigure}>配置平台</Button></CardHeader><CardContent><form onSubmit={save} className="wb-stack">
    <fieldset className="wb-form-grid" aria-label="取号策略设置" disabled={busy||!policy}>
      <Field label="单号价格上限（人民币）" note="按人民币换算筛选报价，购买前再次核对上限。"><Input aria-label="单号价格上限（人民币）" type="number" min="0.01" max="100" step="0.01" value={draft.maxPriceCny} onChange={e=>set("maxPriceCny",e.target.value===""?"":Number(e.target.value))} required/></Field>
      <SelectField label="取号价格顺序" value={draft.priceOrder} onChange={value=>set("priceOrder",value)} options={[["desc","高价优先（预算内从高到低）"],["asc","低价优先（原策略）"]]}/>
      <ToggleField label="不限取号次数" checked={draft.maxAttempts===null} onChange={value=>set("maxAttempts",value?null:3)} note="关闭后可限制每次接码最多取到的号码数；查询报价和等待退款不占次数。"/>
      {draft.maxAttempts!==null&&<NumberField label="每次接码最多取号数量" min={1} max={10000} value={draft.maxAttempts} onChange={value=>set("maxAttempts",value)}/>}
      <NumberField label="余额与报价重试间隔（秒）" min={1} max={3600} value={draft.balanceRetrySeconds} onChange={value=>set("balanceRetrySeconds",value)} note="余额不足或暂无可用线路时，等待此间隔后再试。"/>
      <NumberField label="成功渠道连续失败移出次数" min={1} max={1000} value={draft.memoryFailureLimit} onChange={value=>set("memoryFailureLimit",value)} note="收到短信的渠道优先使用，连续接码失败达到此值后移出成功库。"/>
    </fieldset>
    <p className="wb-muted">旧订单继续在后台取消；已取到的号码继续处理，达到数量上限后停止购买新号码。</p>
    <p className="wb-muted">高价优先仍保留成功渠道优先；参考平台统计和本机到码记录调整国家顺序，不新增失败暂停或订单上限。价格高不代表必定到码，已触发的平台限制仍按恢复时间执行。</p>
    {error&&<p className="wb-error" role="alert">{error}</p>}
    <div className="wb-save-bar"><Button type="submit" disabled={!policy||!dirty||busy}><Save/>{busy?"保存中…":"保存取号策略"}</Button><span role="status">{notice||(dirty?"有未保存的修改":"修改后保存生效")}</span></div>
  </form></CardContent></Card>;
}
