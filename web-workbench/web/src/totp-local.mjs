export function parseTotp(value) {
  let secret=value.trim();
  if (secret.startsWith("otpauth://")) {
    const url=new URL(secret);
    if(url.hostname!=="totp"||url.searchParams.get("algorithm")&&!/^SHA1$/i.test(url.searchParams.get("algorithm"))||url.searchParams.get("digits")&&url.searchParams.get("digits")!=="6"||url.searchParams.get("period")&&url.searchParams.get("period")!=="30") throw new Error("仅支持 SHA1、6 位、30 秒的 TOTP");
    secret=url.searchParams.get("secret")||"";
  }
  secret=secret.toUpperCase().replace(/[\s=-]/g,"");
  if(!/^[A-Z2-7]{16,128}$/.test(secret))throw new Error("请输入有效的 Base32 密钥或 otpauth 链接");
  return secret;
}
export async function generateTotp(value,at=Date.now(),cryptoImpl=globalThis.crypto) {
  const secret=parseTotp(value),alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";let bits="";
  for(const ch of secret)bits+=alphabet.indexOf(ch).toString(2).padStart(5,"0");
  const bytes=Uint8Array.from((bits.match(/.{8}/g)||[]).map(b=>parseInt(b,2))),counter=new Uint8Array(8);
  new DataView(counter.buffer).setBigUint64(0,BigInt(Math.floor(at/30000)));
  const key=await cryptoImpl.subtle.importKey("raw",bytes,{name:"HMAC",hash:"SHA-1"},false,["sign"]);
  const digest=new Uint8Array(await cryptoImpl.subtle.sign("HMAC",key,counter)),offset=digest.at(-1)&15;
  const number=new DataView(digest.buffer).getUint32(offset)&0x7fffffff;
  return String(number%1000000).padStart(6,"0");
}
