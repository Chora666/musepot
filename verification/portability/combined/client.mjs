// Browser only. Use only a fresh result of the fixed private action, never a user URL.
export async function verifySample(receipt){
  const {phase,bytes,sha256,url}=receipt;
  if(!['put','reopen'].includes(phase) || bytes!==64 || typeof url!=='string' || !url.trim() ||
    typeof sha256!=='string' || !/^[a-f0-9]{64}$/.test(sha256))throw Error('Invalid receipt');
  const target=new URL(url,document.baseURI);
  if(target.protocol!=='https:' || target.origin!==location.origin || target.username ||
    target.password || target.hash)throw Error('Private same-origin URL required');
  const response=await fetch(target,{credentials:'same-origin',mode:'same-origin',redirect:'error',
    cache:'no-store',referrerPolicy:'no-referrer'});
  if(response.status!==200 || response.redirected || !response.body)throw Error('Sample unavailable');
  const reader=response.body.getReader();
  const data=new Uint8Array(64);
  let length=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      if(length+value.length>64)throw Error('Oversized sample');
      data.set(value,length);
      length+=value.length;
    }
  }finally{await reader.cancel();}
  if(length!==64)throw Error('Truncated sample');
  const observed=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),
    n=>n.toString(16).padStart(2,'0')).join('');
  if(observed!==sha256)throw Error('Sample mismatch');
  return {phase,bytes:length,sha256:observed,channel:'owner-page-same-origin'};
}
