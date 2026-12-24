// Fixed binary fixture only. Some server isolates lack browser globals.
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
// The fixed runner never supplies a query string. Do not silently drop one.
export class URLSearchParams extends Map{
  constructor(s){super();if(s)throw Error('unsupported query');}
}
function id(){
  const data=crypto.getRandomValues(new Uint8Array(16));
  return Array.from(data,n=>n.toString(16).padStart(2,'0')).join('');
}
export {id as 'crypto.randomUUID'};
