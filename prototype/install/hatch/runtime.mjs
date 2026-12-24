// Server-only adapter for URL queries emitted by the embedded bridge.
export class URLSearchParams {
  constructor(input=''){
    const decode=value=>decodeURIComponent(value.replace(/\+/g,' '));
    this.pairs=input.split('&').filter(Boolean).map(pair=>{
      const i=pair.indexOf('=');
      return i<0?[decode(pair),'']:[decode(pair.slice(0,i)),decode(pair.slice(i+1))];
    });
  }
  has(k){return this.pairs.some(([key])=>key===k);}
  get(k){return this.pairs.find(([key])=>key===k)?.[1]??null;}
  [Symbol.iterator](){return this.pairs[Symbol.iterator]();}
}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function atob(s){
  if(typeof s!=='string'||s.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(s))throw Error('base64');
  let bits=0,n=0,out='';
  for(const c of s){
    if(c==='=')break;
    n=(n<<6)|alphabet.indexOf(c);
    bits+=6;
    if(bits>=8){bits-=8;out+=String.fromCharCode((n>>>bits)&255);}
  }
  return out;
}
function id(){
  const data=crypto.getRandomValues(new Uint8Array(16));
  return Array.from(data,n=>n.toString(16).padStart(2,'0')).join('');
}
export {id as 'crypto.randomUUID'};
