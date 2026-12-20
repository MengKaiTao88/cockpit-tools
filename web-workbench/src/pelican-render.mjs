// One isolated, offline browser profile per rendering. No generated document
// is sent to the workbench or opened with the user's browser profile.
import {chromium} from 'playwright-core';
import {crc32} from 'node:zlib';
import {existsSync} from 'node:fs';
import {join} from 'node:path';

const u32=n=>{const out=Buffer.alloc(4);out.writeUInt32BE(n);return out;};
function chunk(name,data){
  const content=Buffer.concat([Buffer.from(name),data]);
  return Buffer.concat([u32(data.length),content,u32(crc32(content))]);
}
function chunks(png){
  const result=[];
  for(let i=8;i<png.length;){
    const len=png.readUInt32BE(i);
    result.push({name:png.toString('ascii',i+4,i+8),data:png.subarray(i+8,i+8+len)});
    i+=len+12;
  }
  return result;
}
function animate(frames){
  const head=chunks(frames[0].png).find(c=>c.name==='IHDR').data;
  const parts=[frames[0].png.subarray(0,8),chunk('IHDR',head),chunk('acTL',Buffer.concat([u32(frames.length),u32(0)]))];
  let seq=0;
  for(const [index,{png,at}] of frames.entries()){
    const delay=Buffer.alloc(6);
    delay.writeUInt16BE(Math.min(1000,Math.max(35,(frames[index+1]?.at??at+100)-at)));
    delay.writeUInt16BE(1000,2);
    parts.push(chunk('fcTL',Buffer.concat([u32(seq++),head.subarray(0,8),u32(0),u32(0),delay])));
    for(const {name,data} of chunks(png))if(name==='IDAT')
      parts.push(index?chunk('fdAT',Buffer.concat([u32(seq++),data])):chunk('IDAT',data));
  }
  return Buffer.concat([...parts,chunk('IEND',Buffer.alloc(0))]);
}

const files=[
  join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe'),
  join(process.env['ProgramFiles(x86)']||process.env.ProgramFiles,'Microsoft/Edge/Application/msedge.exe')
];
const executablePath=files.find(existsSync);
if(!executablePath)throw Error('browser unavailable');
let html='';
process.stdin.setEncoding('utf8');
for await(const part of process.stdin)html+=part;
html=html.trim().replace(/^\x60{3}(?:html|svg|xml)?\s*\n([\s\S]+?)\n\x60{3}$/i,'$1').trim();
if(!/<(?:html|svg|!doctype\s+html)\b/i.test(html)||html.length>512000)throw Error('missing document');
const browser=await chromium.launch({executablePath,headless:true,chromiumSandbox:true,timeout:7500,
  args:['--disable-extensions','--disable-background-networking','--disable-sync','--disable-quic',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp','--host-resolver-rules=MAP * ~NOTFOUND',
    '--proxy-server=http://127.0.0.1:1','--proxy-bypass-list=<-loopback>','--js-flags=--max-old-space-size=96']});
try{
  const context=await browser.newContext({viewport:{width:960,height:640},deviceScaleFactor:0.5,
    offline:true,acceptDownloads:false,serviceWorkers:'block',permissions:[]});
  const address='https://pelican.invalid/';
  let delivered=false;
  const csp="sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'";
  await context.route('**/*',route=>{
    if(delivered||route.request().url()!==address||!route.request().isNavigationRequest())return route.abort();
    delivered=true;
    return route.fulfill({contentType:'text/html; charset=utf-8',headers:{'Content-Security-Policy':csp,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'},body:html});
  });
  const page=await context.newPage();
  page.setDefaultTimeout(3000);
  await page.goto(address,{waitUntil:'load'});
  if(!await page.locator('svg').count())throw Error('no svg');
  const frames=[];
  let size=0;
  for(let i=0;i<16;i++){
    await new Promise(r=>setTimeout(r,i===0?220:55));
    if(page.url()!==address)throw Error('navigation');
    const png=await page.screenshot({type:'png',timeout:2000,scale:'device'});
    if((size+=png.length)>2800000)break;
    frames.push({png,at:Date.now()});
  }
  if(!frames.length||frames.every(f=>f.png.length<1350))throw Error('empty');
  const animated=frames.some(f=>!f.png.equals(frames[0].png));
  const still=frames[Math.floor(frames.length/2)].png;
  const output=animated?animate(frames):still;
  const samples=frames.length<3?frames.map(f=>f.png):[frames[0].png,still,frames.at(-1).png];
  process.stdout.write(JSON.stringify({image:output.toString('base64'),still:still.toString('base64'),frames:samples.map(png=>png.toString('base64')),animated}));
}finally{await browser.close();}
