let bound;
export function connect(api){bound=api;}
export const api={musepot:(input,signal)=>bound.musepot(input,signal)};
export function bytesToBase64(data){
  let s='';
  for(let i=0;i<data.length;i+=8192)s+=String.fromCharCode(...data.subarray(i,i+8192));
  return btoa(s);
}
